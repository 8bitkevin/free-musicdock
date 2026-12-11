import { contextBridge, ipcRenderer, webFrame } from 'electron'

// 该 preload 在 sandbox 下运行，必须保持单文件产物：
// 这里内联 channel 常量，避免与主进程入口共享模块而被拆出 require 相对 chunk。
const HTTP_REQUEST_CHANNEL = 'fmd:http:request'
const HTTP_ABORT_CHANNEL = 'fmd:http:abort'
const CRYPTO_SYNC_CHANNEL = 'fmd:crypto:sync'
const ZLIB_INFLATE_CHANNEL = 'fmd:zlib:inflate'
const ZLIB_DEFLATE_CHANNEL = 'fmd:zlib:deflate'

const USER_API_RENDERER_EVENT_NAME = {
  initEnv: 'userApi_initEnv',
  init: 'userApi_init',
  request: 'userApi_request',
  response: 'userApi_response',
  openDevTools: 'userApi_openDevTools',
  showUpdateAlert: 'userApi_showUpdateAlert',
  getProxy: 'userApi_getProxy',
  proxyUpdate: 'userApi_proxyUpdate',
}

const sendMessage = (action, data, status, message) => {
  ipcRenderer.send(action, { data, status, message })
}

let isInitedApi = false
let isShowedUpdateAlert = false
let requestSeq = 0
const EVENT_NAMES = {
  request: 'request',
  inited: 'inited',
  updateAlert: 'updateAlert',
}
const eventNames = Object.values(EVENT_NAMES)
const events = {
  request: null,
}
const allSources = ['kw', 'kg', 'tx', 'wy', 'mg', 'local']
const supportQualitys = {
  kw: ['128k', '320k', 'flac', 'flac24bit'],
  kg: ['128k', '320k', 'flac', 'flac24bit'],
  tx: ['128k', '320k', 'flac', 'flac24bit'],
  wy: ['128k', '320k', 'flac', 'flac24bit'],
  mg: ['128k', '320k', 'flac', 'flac24bit'],
  local: [],
}
const supportActions = {
  kw: ['musicUrl'],
  kg: ['musicUrl'],
  tx: ['musicUrl'],
  wy: ['musicUrl'],
  mg: ['musicUrl'],
  xm: ['musicUrl'],
  local: ['musicUrl', 'lyric', 'pic'],
}

const toBytes = (value) => {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (Array.isArray(value)) return Uint8Array.from(value)
  if (typeof value === 'string') return new TextEncoder().encode(value)
  if (value && typeof value === 'object' && typeof value.length === 'number') return Uint8Array.from(value)
  throw new Error('Invalid binary data')
}

const bytesToBinaryString = (bytes) => {
  let result = ''
  for (let i = 0; i < bytes.length; i++) result += String.fromCharCode(bytes[i])
  return result
}

const bytesToBase64 = (bytes) => btoa(bytesToBinaryString(bytes))
const base64ToBytes = (value) => {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 0xff
  return bytes
}
const hexToBytes = (value) => {
  const clean = value.length % 2 === 0 ? value : `0${value}`
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16)
  return bytes
}
const bytesToHex = (bytes) => {
  let result = ''
  for (let i = 0; i < bytes.length; i++) result += bytes[i].toString(16).padStart(2, '0')
  return result
}

const bufferToString = (value, format) => {
  const bytes = toBytes(value)
  if (format === 'base64') return bytesToBase64(bytes)
  if (format === 'hex') return bytesToHex(bytes)
  if (format === 'binary' || format === 'latin1') return bytesToBinaryString(bytes)
  return new TextDecoder().decode(bytes)
}

const bufferFrom = (value, encoding) => {
  if (typeof value !== 'string') return toBytes(value)
  if (encoding === 'base64') return base64ToBytes(value)
  if (encoding === 'hex') return hexToBytes(value)
  if (encoding === 'binary' || encoding === 'latin1') return Uint8Array.from(value, char => char.charCodeAt(0) & 0xff)
  return new TextEncoder().encode(value)
}

const cryptoCall = (request) => {
  const result = ipcRenderer.sendSync(CRYPTO_SYNC_CHANNEL, request)
  if (!result) throw new Error('Crypto bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const encryptAes = (buffer, mode, key, iv) => {
  const algorithm = mode === 'aes-128-ecb' ? 'aes-128-ecb' : 'aes-128-cbc'
  const request = {
    op: 'aes-encrypt',
    algorithm,
    key: toBytes(key),
    data: toBytes(buffer),
  }
  if (algorithm === 'aes-128-cbc' && iv != null && iv !== '') request.iv = toBytes(iv)
  return cryptoCall(request)
}

const encryptRsa = (buffer, key) => {
  const data = toBytes(buffer)
  if (data.length > 128) throw new Error('RSA data too large')
  const padded = new Uint8Array(128)
  padded.set(data, 128 - data.length)
  return cryptoCall({ op: 'rsa-no-padding-encrypt', key, data: padded })
}

const zlibCall = async(channel, data) => {
  const result = await ipcRenderer.invoke(channel, { data: toBytes(data) })
  if (!result) throw new Error('Zlib bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const hasHeader = (headers, name) => {
  return Object.keys(headers).some(key => key.toLowerCase() === name)
}

const verifyLyricInfo = (info) => {
  if (typeof info != 'object' || typeof info.lyric != 'string') throw new Error('failed')
  if (info.lyric.length > 51200) throw new Error('failed')
  return {
    lyric: info.lyric,
    tlyric: (typeof info.tlyric == 'string' && info.tlyric.length < 5120) ? info.tlyric : null,
    rlyric: (typeof info.rlyric == 'string' && info.rlyric.length < 5120) ? info.rlyric : null,
    fmdlyric: (typeof info.fmdlyric == 'string' && info.fmdlyric.length < 8192) ? info.fmdlyric : null,
  }
}

const handleRequest = (context, { requestKey, data }) => {
  if (!events.request) return sendMessage(USER_API_RENDERER_EVENT_NAME.response, { requestKey }, false, 'Request event is not defined')
  try {
    events.request.call(context, { source: data.source, action: data.action, info: data.info }).then(response => {
      let sendData = {
        requestKey,
      }
      switch (data.action) {
        case 'musicUrl':
          if (typeof response != 'string' || response.length > 2048 || !/^https?:/.test(response)) throw new Error('failed')
          sendData.result = {
            source: data.source,
            action: data.action,
            data: {
              type: data.info.type,
              url: response,
            },
          }
          break
        case 'lyric':
          sendData.result = {
            source: data.source,
            action: data.action,
            data: verifyLyricInfo(response),
          }
          break
        case 'pic':
          if (typeof response != 'string' || response.length > 2048 || !/^https?:/.test(response)) throw new Error('failed')
          sendData.result = {
            source: data.source,
            action: data.action,
            data: response,
          }
          break
      }
      sendMessage(USER_API_RENDERER_EVENT_NAME.response, sendData, true)
    }).catch(err => {
      sendMessage(USER_API_RENDERER_EVENT_NAME.response, { requestKey }, false, err.message)
    })
  } catch (err) {
    sendMessage(USER_API_RENDERER_EVENT_NAME.response, { requestKey }, false, err.message)
  }
}

/**
 * @param {*} context
 * @param {*} info {
 *                    openDevTools: false,
 *                    message: 'xxx',
 *                    sources: {
 *                         kw: ['128k', '320k', 'flac', 'flac24bit'],
 *                         kg: ['128k', '320k', 'flac', 'flac24bit'],
 *                         tx: ['128k', '320k', 'flac', 'flac24bit'],
 *                         wy: ['128k', '320k', 'flac', 'flac24bit'],
 *                         mg: ['128k', '320k', 'flac', 'flac24bit'],
 *                     }
 *                 }
 */
const handleInit = (context, info) => {
  if (!info) {
    sendMessage(USER_API_RENDERER_EVENT_NAME.init, null, false, 'Missing required parameter init info')
    return
  }
  if (info.openDevTools === true) {
    sendMessage(USER_API_RENDERER_EVENT_NAME.openDevTools)
  }
  const sourceInfo = {
    sources: {},
  }
  try {
    for (const source of allSources) {
      const userSource = info.sources[source]
      if (!userSource || userSource.type !== 'music') continue
      const qualitys = supportQualitys[source]
      const actions = supportActions[source]
      sourceInfo.sources[source] = {
        type: 'music',
        actions: actions.filter(a => userSource.actions.includes(a)),
        qualitys: qualitys.filter(q => userSource.qualitys.includes(q)),
      }
    }
  } catch (error) {
    sendMessage(USER_API_RENDERER_EVENT_NAME.init, null, false, error.message)
    return
  }
  sendMessage(USER_API_RENDERER_EVENT_NAME.init, sourceInfo, true)

  ipcRenderer.on(USER_API_RENDERER_EVENT_NAME.request, (event, data) => {
    handleRequest(context, data)
  })
}

const handleShowUpdateAlert = (data, resolve, reject) => {
  if (!data || typeof data != 'object') return reject(new Error('parameter format error.'))
  if (!data.log || typeof data.log != 'string') return reject(new Error('log is required.'))
  if (data.updateUrl && !/^https?:\/\/[^\s$.?#].[^\s]*$/.test(data.updateUrl) && data.updateUrl.length > 1024) delete data.updateUrl
  if (data.log.length > 1024) data.log = data.log.substring(0, 1024) + '...'
  sendMessage(USER_API_RENDERER_EVENT_NAME.showUpdateAlert, {
    log: data.log,
    updateUrl: data.updateUrl,
  })
  resolve()
}

const onError = (errorMessage) => {
  if (isInitedApi) return
  isInitedApi = true
  if (errorMessage.length > 1024) errorMessage = errorMessage.substring(0, 1024) + '...'
  sendMessage(USER_API_RENDERER_EVENT_NAME.init, null, false, errorMessage)
}

const initEnv = (userApi) => {
  const api = {
    EVENT_NAMES,
    request(url, options = {}, callback) {
      if (typeof callback !== 'function') return () => {}
      const requestId = `user_api_${Date.now().toString(36)}_${++requestSeq}`
      const headers = {}
      const rawHeaders = options.headers && typeof options.headers === 'object' ? options.headers : {}
      for (const [key, value] of Object.entries(rawHeaders)) headers[key] = value

      let body = options.body ?? null
      let format = 'text'
      if (body == null && options.form && typeof options.form === 'object') {
        body = new URLSearchParams(options.form).toString()
        if (!hasHeader(headers, 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded'
      } else if (body == null && options.formData) {
        callback.call(this, new Error('formData is not supported'), null, null)
        return () => {}
      } else if (body != null && typeof body === 'object' && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer)) {
        format = 'json'
      }

      let aborted = false
      const timeout = options.response_timeout ?? options.timeout
      const promise = ipcRenderer.invoke(HTTP_REQUEST_CHANNEL, {
        requestId,
        url,
        method: options.method || 'get',
        headers,
        body,
        format,
        responseEncoding: 'base64',
        timeout: typeof timeout === 'number' && timeout > 0 ? Math.min(timeout, 60_000) : 60_000,
      })

      promise.then(result => {
        if (aborted) return
        if (!result || !result.ok) {
          callback.call(this, new Error(result?.error?.message ?? 'Request failed'), null, null)
          return
        }
        const response = result.response
        const bytes = base64ToBytes(response.body || '')
        const text = new TextDecoder().decode(bytes)
        let parsed = text
        try {
          parsed = JSON.parse(text)
        } catch {}
        callback.call(this, null, {
          statusCode: response.statusCode,
          statusMessage: response.statusMessage,
          headers: response.headers,
          bytes: bytes.length,
          raw: bytes,
          body: parsed,
        }, parsed)
      }).catch(err => {
        if (!aborted) callback.call(this, err, null, null)
      })

      return () => {
        aborted = true
        ipcRenderer.send(HTTP_ABORT_CHANNEL, requestId)
      }
    },
    send(eventName, data) {
      return new Promise((resolve, reject) => {
        if (!eventNames.includes(eventName)) return reject(new Error('The event is not supported: ' + eventName))
        switch (eventName) {
          case EVENT_NAMES.inited:
            if (isInitedApi) return reject(new Error('Script is inited'))
            isInitedApi = true
            handleInit(this, data)
            resolve()
            break
          case EVENT_NAMES.updateAlert:
            if (isShowedUpdateAlert) return reject(new Error('The update alert can only be called once.'))
            isShowedUpdateAlert = true
            handleShowUpdateAlert(data, resolve, reject)
            break
          default:
            reject(new Error('Unknown event name: ' + eventName))
        }
      })
    },
    on(eventName, handler) {
      if (!eventNames.includes(eventName)) return Promise.reject(new Error('The event is not supported: ' + eventName))
      switch (eventName) {
        case EVENT_NAMES.request:
          events.request = handler
          break
        default: return Promise.reject(new Error('The event is not supported: ' + eventName))
      }
      return Promise.resolve()
    },
    utils: {
      crypto: {
        aesEncrypt(buffer, mode, key, iv) {
          return encryptAes(buffer, mode, key, iv)
        },
        rsaEncrypt(buffer, key) {
          return encryptRsa(buffer, key)
        },
        randomBytes(size) {
          return cryptoCall({ op: 'random-bytes', size })
        },
        md5(str) {
          return cryptoCall({ op: 'hash', algorithm: 'md5', data: str })
        },
      },
      buffer: {
        from(value, encoding) {
          return bufferFrom(value, encoding)
        },
        bufToString(buf, format) {
          return bufferToString(buf, format)
        },
      },
      zlib: {
        inflate(buf) {
          return zlibCall(ZLIB_INFLATE_CHANNEL, buf)
        },
        deflate(data) {
          return zlibCall(ZLIB_DEFLATE_CHANNEL, data)
        },
      },
    },
    currentScriptInfo: {
      name: userApi.name,
      description: userApi.description,
      version: userApi.version,
      author: userApi.author,
      homepage: userApi.homepage,
      rawScript: userApi.script,
    },
    version: '2.0.0',
    env: 'desktop',
  }

  contextBridge.exposeInMainWorld('fmd', api)
  // 兼容仍使用旧全局名的自定义源脚本
  contextBridge.exposeInMainWorld('lx', api)

  contextBridge.exposeInMainWorld('__fmd_init_error_handler__', {
    sendError(errorMessage) {
      onError(errorMessage)
    },
  })

  webFrame.executeJavaScript(`(() => {
window.addEventListener('error', (event) => {
  if (event.isTrusted) globalThis.__fmd_init_error_handler__.sendError(event.message.replace(/^Uncaught\\sError:\\s/, ''))
})
window.addEventListener('unhandledrejection', (event) => {
  if (!event.isTrusted) return
  const message = typeof event.reason === 'string' ? event.reason : event.reason?.message ?? String(event.reason)
  globalThis.__fmd_init_error_handler__.sendError(message.replace(/^Error:\\s/, ''))
})
})()`)

  webFrame.executeJavaScript(userApi.script).catch(_ => _)
}

ipcRenderer.on(USER_API_RENDERER_EVENT_NAME.initEnv, (event, data) => {
  initEnv(data)
})
