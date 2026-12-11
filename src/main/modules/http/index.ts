// 主窗口网络能力的 Main 侧实现：渲染层通过 preload 调用，Main 统一做
// URL/方法/超时校验、代理、签名与取消，避免渲染层直接持有 needle/tunnel。

import { app, ipcMain } from 'electron'
import needle from 'needle'
import { deflateRaw } from 'node:zlib'
import { httpOverHttp, httpsOverHttp } from 'tunnel'
import { REQUEST_SIGN_HEADER } from '@common/constants'
import { isTrustedIpcSender, isUserApiWebContents } from '@main/ipc/sender'
import { acquireUserApiRequestSlot, isHostPermitted } from '@main/modules/userApi/permissions'
import { getProxy } from '@main/utils'
import {
  HTTP_ABORT_CHANNEL,
  HTTP_REQUEST_CHANNEL,
  normalizeHttpRequest,
  type FmdHttpResult,
  type NormalizedHttpRequest,
} from '@shared/http'

const maxResponseBytes = 30 * 1024 * 1024
const defaultHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Safari/537.36',
}

interface Abortable {
  abort: () => void
}

const activeRequests = new Map<string, Abortable>()
const abortedRequests = new Set<string>()

const createAgent = (url: string) => {
  const proxy = getProxy()
  if (!proxy?.host) return undefined
  const options = { proxy: { host: proxy.host, port: proxy.port } }
  return url.startsWith('https:') ? httpsOverHttp(options) : httpOverHttp(options)
}

const deflateRawAsync = (data: Buffer): Promise<Buffer> => new Promise((resolve, reject) => {
  deflateRaw(data, (err, buf) => {
    if (err) reject(err)
    else resolve(buf)
  })
})

// 部分音源要求请求头携带签名，签名依赖应用版本与压缩结果，统一在 Main 计算。
const signHeaders = async(url: string, headers: Record<string, string | string[]>): Promise<void> => {
  if (!(REQUEST_SIGN_HEADER in headers)) return

  const urlPath = url.replace(/^https?:\/\/[\w.:]+\//, '/')
  let secret = Buffer.from(REQUEST_SIGN_HEADER, 'hex').toString()
  secret = secret.replace(secret.substr(-1), '')
  secret = Buffer.from(secret, 'base64').toString()

  const [baseVersion = '', betaVersion = ''] = app.getVersion().split('-')
  const digits = baseVersion.split('.').map(n => n.length < 3 ? n.padStart(3, '0') : n).join('')
  const regx = /(?:\d\w)+/g
  const matched = `${urlPath}${digits}`.match(regx)
  const raw = Buffer.from(JSON.stringify(matched, null, 1).concat(digits))
  const compressed = await deflateRawAsync(Buffer.from(raw.toString('base64')))

  headers[secret] = `${compressed.toString('hex')}&${parseInt(digits)}${betaVersion}`
  delete headers[REQUEST_SIGN_HEADER]
}

const toFailure = (err: unknown, fallbackCode: string): FmdHttpResult => {
  const error = err instanceof Error ? err : new Error(String(err))
  return {
    ok: false,
    error: {
      message: error.message,
      code: (error as NodeJS.ErrnoException).code ?? fallbackCode,
    },
  }
}

const handleRequest = async(payload: unknown, isUserApi = false): Promise<FmdHttpResult> => {
  let request: NormalizedHttpRequest
  try {
    request = normalizeHttpRequest(payload)
  } catch (err) {
    return toFailure(err, 'INVALID_INPUT')
  }

  let releaseUserApiSlot: (() => void) | null = null
  if (isUserApi) {
    const hostname = new URL(request.url).hostname
    if (!isHostPermitted(hostname)) {
      return { ok: false, error: { message: `Domain not allowed: ${hostname}`, code: 'DOMAIN_NOT_ALLOWED' } }
    }
    const slot = acquireUserApiRequestSlot()
    if (!slot.allowed) {
      return { ok: false, error: { message: 'Request limit exceeded', code: slot.reason ?? 'RATE_LIMITED' } }
    }
    releaseUserApiSlot = slot.release
  }

  const headers = Object.assign({}, defaultHeaders, request.headers)
  try {
    await signHeaders(request.url, headers)
  } catch (err) {
    releaseUserApiSlot?.()
    return toFailure(err, 'SIGN_FAILED')
  }

  const options: needle.NeedleOptions = {
    headers,
    timeout: request.timeout,
    response_timeout: request.timeout,
    json: request.format === 'json',
    agent: createAgent(request.url),
  }

  const data = (request.body ?? null) as needle.BodyData

  try {
    return await new Promise<FmdHttpResult>(resolve => {
      const req = needle.request(request.method, request.url, data, options, (err, resp) => {
        activeRequests.delete(request.requestId)
        abortedRequests.delete(request.requestId)
        if (err) {
          resolve(toFailure(err, 'REQUEST_FAILED'))
          return
        }
        if (resp.raw && resp.raw.length > maxResponseBytes) {
          resolve({ ok: false, error: { message: 'Response too large', code: 'RESPONSE_TOO_LARGE' } })
          return
        }
        resolve({
          ok: true,
          response: {
            statusCode: resp.statusCode ?? 0,
            statusMessage: resp.statusMessage ?? '',
            headers: resp.headers,
            body: resp.raw
              ? resp.raw.toString(request.responseEncoding === 'base64' ? 'base64' : 'utf8')
              : '',
          },
        })
      })

      const abortable = req as unknown as { request?: { abort?: () => void }, abort?: () => void }
      const abort = () => {
        // 必须保留方法接收者：直接取出 abort 再调用会在 ClientRequest 内部丢失 this。
        if (abortable.request?.abort) abortable.request.abort()
        else abortable.abort?.()
      }
      activeRequests.set(request.requestId, { abort })
      if (abortedRequests.delete(request.requestId)) abort()
    })
  } finally {
    releaseUserApiSlot?.()
  }
}

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(HTTP_REQUEST_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) return { ok: false, error: 'Untrusted IPC sender' }
    return handleRequest(payload, isUserApiWebContents(event.sender.id))
  })
  ipcMain.on(HTTP_ABORT_CHANNEL, (event, requestId: unknown) => {
    if (!isTrustedIpcSender(event)) return
    if (typeof requestId !== 'string') return
    abortedRequests.add(requestId)
    activeRequests.get(requestId)?.abort()
    activeRequests.delete(requestId)
  })
}
