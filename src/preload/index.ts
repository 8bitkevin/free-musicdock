// 主窗口 preload：只暴露按域收窄的 API，不暴露通用 send/require。
// 兼容过渡期与目标配置：隔离开启时走 contextBridge，关闭时直接挂到 window。

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import type { FmdEnvApi } from '@shared/app'
import { isIpcResult, isKnownIpcChannel, type IpcChannel } from '@shared/contracts/ipc'
import {
  CRYPTO_SYNC_CHANNEL,
  ZLIB_INFLATE_CHANNEL,
  type FmdCodecApi,
  type FmdCryptoRequest,
  type FmdCryptoResult,
  type FmdZlibResult,
} from '@shared/codec'
import {
  DOWNLOAD_ACTION_CHANNEL,
  DOWNLOAD_REQUEST_CHANNEL,
  type DownloadActionEvent,
  type FmdDownloadApi,
  type FmdDownloadRequest,
  type FmdDownloadResult,
} from '@shared/download'
import {
  DESKTOP_CLIPBOARD_READ_CHANNEL,
  DESKTOP_CLIPBOARD_WRITE_CHANNEL,
  DESKTOP_OPEN_DIR_CHANNEL,
  DESKTOP_OPEN_URL_CHANNEL,
  type FmdDesktopApi,
} from '@shared/desktop'
import {
  FS_REQUEST_CHANNEL,
  type FmdFsApi,
  type FmdFsRequest,
  type FmdFsResult,
} from '@shared/fs'
import type { FmdIpcApi } from '@shared/ipcBridge'
import {
  LOCAL_API_ABORT_CHANNEL,
  LOCAL_API_REQUEST_CHANNEL,
  type FmdLocalApi,
} from '@shared/localApi'
import {
  HTTP_ABORT_CHANNEL,
  HTTP_REQUEST_CHANNEL,
  type FmdHttpApi,
  type FmdHttpResult,
} from '@shared/http'
import {
  LIBRARY_REQUEST_CHANNEL,
  type FmdLibraryApi,
  type FmdLibraryRequest,
  type FmdLibraryResult,
} from '@shared/library'

let requestCounter = 0
const createRequestId = (): string => {
  requestCounter += 1
  return `${Date.now().toString(36)}-${requestCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

// 类型化 IPC：channel 必须是共享契约声明的 IpcChannel，未登记的一律拒绝。
const assertChannel = (channel: unknown): IpcChannel => {
  if (!isKnownIpcChannel(channel)) {
    throw new Error(`Blocked IPC channel: ${String(channel)}`)
  }
  return channel
}

// Main 侧统一返回 IpcResult；这里解包为调用方期望的原始值或抛出错误。
const unwrapIpcResult = (raw: unknown): unknown => {
  if (!isIpcResult(raw)) return raw
  if (raw.ok) return raw.value
  throw new Error(raw.error)
}

// 桌面歌词使用 MessagePort，contextBridge 无法透传，改为 window.postMessage 转发。
ipcRenderer.on(WIN_MAIN_RENDERER_EVENT_NAME.process_new_desktop_lyric_client, event => {
  const [port] = event.ports
  if (!port) return
  window.postMessage({ __fmdDesktopLyricPort: true }, '*', [port as unknown as Transferable])
})

// crypto 操作多为同步签名逻辑，用 sendSync 保持调用方原本的同步语义。
const callCryptoSync = (payload: FmdCryptoRequest): string | Uint8Array => {
  const result = ipcRenderer.sendSync(CRYPTO_SYNC_CHANNEL, payload) as FmdCryptoResult | undefined
  if (!result) throw new Error('Crypto bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const asBytes = (value: string | Uint8Array): Uint8Array => {
  if (typeof value === 'string') throw new Error('Invalid binary result')
  return value
}

const callFs = async(payload: FmdFsRequest): Promise<FmdFsResult> => {
  const result = await ipcRenderer.invoke(FS_REQUEST_CHANNEL, payload) as FmdFsResult | undefined
  if (!result) throw new Error('FS bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result
}

const fsApi: FmdFsApi = {
  fs: {
    async exists(path) {
      const result = await callFs({ op: 'exists', path })
      return result.ok && result.value === true
    },
    async readTextFile(path) {
      const result = await callFs({ op: 'read-text', path })
      if (result.ok && typeof result.value === 'string') return result.value
      throw new Error('Invalid read result')
    },
    async mkdir(path) {
      await callFs({ op: 'mkdir', path })
    },
    async remove(path) {
      await callFs({ op: 'remove', path })
    },
    async copyFile(source, target) {
      await callFs({ op: 'copy', source, target })
    },
    async moveFile(source, target) {
      await callFs({ op: 'move', source, target })
    },
  },
}

const codecApi: FmdCodecApi = {
  zlib: {
    async inflate(options) {
      const result = await ipcRenderer.invoke(ZLIB_INFLATE_CHANNEL, options) as FmdZlibResult | undefined
      if (!result) throw new Error('Zlib bridge is unavailable')
      if (!result.ok) throw new Error(result.error)
      return result.value
    },
  },
  crypto: {
    hashSync(algorithm, data) {
      const value = callCryptoSync({ op: 'hash', algorithm, data })
      if (typeof value !== 'string') throw new Error('Invalid hash result')
      return value
    },
    aesEncryptSync(options) {
      return asBytes(callCryptoSync({ op: 'aes-encrypt', ...options }))
    },
    aesDecryptSync(options) {
      return asBytes(callCryptoSync({ op: 'aes-decrypt', ...options }))
    },
    randomBytesSync(size) {
      return asBytes(callCryptoSync({ op: 'random-bytes', size }))
    },
    rsaNoPaddingEncryptSync(options) {
      return asBytes(callCryptoSync({ op: 'rsa-no-padding-encrypt', ...options }))
    },
  },
}

const callLibrary = async(payload: FmdLibraryRequest): Promise<unknown> => {
  const result = await ipcRenderer.invoke(LIBRARY_REQUEST_CHANNEL, payload) as FmdLibraryResult | undefined
  if (!result) throw new Error('Library bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const libraryApi: FmdLibraryApi = {
  library: {
    async createLocalMusicInfos(filePaths) {
      return await callLibrary({ op: 'create-local-music', filePaths }) as FMD.Music.MusicInfoLocal[]
    },
    async getMusicFilePic(filePath) {
      return await callLibrary({ op: 'music-file-pic', filePath }) as string
    },
    async getMusicFileLyric(filePath) {
      return await callLibrary({ op: 'music-file-lyric', filePath }) as FMD.Music.LyricInfo | null
    },
    async exportPlayListToText(savePath, lists, isMerge) {
      await callLibrary({ op: 'export-text', savePath, lists, isMerge })
    },
    async exportPlayListToCSV(savePath, lists, isMerge, header) {
      await callLibrary({ op: 'export-csv', savePath, lists, isMerge, header })
    },
    async saveFmdConfigFile(path, data) {
      await callLibrary({ op: 'save-config', path, data })
    },
    async readFmdConfigFile(path) {
      return await callLibrary({ op: 'read-config', path })
    },
  },
}

const callDownload = async(payload: FmdDownloadRequest): Promise<unknown> => {
  const result = await ipcRenderer.invoke(DOWNLOAD_REQUEST_CHANNEL, payload) as FmdDownloadResult | undefined
  if (!result) throw new Error('Download bridge is unavailable')
  if (!result.ok) throw new Error(result.error)
  return result.value
}

const downloadApi: FmdDownloadApi = {
  download: {
    async createDownloadTasks(list, quality, fileNameFormat, qualityList, listId) {
      return await callDownload({
        op: 'create-tasks',
        list,
        quality,
        fileNameFormat,
        qualityList,
        listId,
      }) as FMD.Download.ListItem[]
    },
    async startTask(downloadInfo, savePath, skipExistFile, proxy) {
      await callDownload({ op: 'start', downloadInfo, savePath, skipExistFile, proxy })
    },
    async pauseTask(id) {
      await callDownload({ op: 'pause', id })
    },
    async removeTask(id) {
      await callDownload({ op: 'remove', id })
    },
    async updateUrl(id, url) {
      await callDownload({ op: 'update-url', id, url })
    },
    async writeMeta(info, lyric, proxy) {
      await callDownload({ op: 'write-meta', info, lyric, proxy })
    },
    async saveLrc(lrcData, info) {
      await callDownload({ op: 'save-lrc', lrcData, info })
    },
    onAction(listener) {
      const handler = (_event: IpcRendererEvent, event: DownloadActionEvent) => listener(event)
      ipcRenderer.on(DOWNLOAD_ACTION_CHANNEL, handler)
      return () => {
        ipcRenderer.removeListener(DOWNLOAD_ACTION_CHANNEL, handler)
      }
    },
  },
}

const httpApi: FmdHttpApi = {
  http: {
    request(options) {
      const requestId = createRequestId()
      const promise = ipcRenderer.invoke(HTTP_REQUEST_CHANNEL, {
        ...options,
        requestId,
      }) as Promise<FmdHttpResult>
      return {
        requestId,
        promise,
        abort() {
          ipcRenderer.send(HTTP_ABORT_CHANNEL, requestId)
        },
      }
    },
  },
}

const localApi: FmdLocalApi = {
  localApi: {
    request(options) {
      const requestId = createRequestId()
      const promise = ipcRenderer.invoke(LOCAL_API_REQUEST_CHANNEL, {
        ...options,
        requestId,
      }) as Promise<FmdHttpResult>
      return {
        requestId,
        promise,
        abort() {
          ipcRenderer.send(LOCAL_API_ABORT_CHANNEL, requestId)
        },
      }
    },
  },
}

const ipcApi: FmdIpcApi = {
  ipc: {
    send(channel, params) {
      ipcRenderer.send(assertChannel(channel), params)
    },
    invoke(channel, params) {
      return ipcRenderer.invoke(assertChannel(channel), params).then(unwrapIpcResult)
    },
    on(channel, listener) {
      const name = assertChannel(channel)
      const handler = (_event: IpcRendererEvent, params: unknown) => listener(params)
      ipcRenderer.on(name, handler)
      return () => {
        ipcRenderer.removeListener(name, handler)
      }
    },
    once(channel, listener) {
      ipcRenderer.once(assertChannel(channel), (_event: IpcRendererEvent, params: unknown) => listener(params))
    },
  },
}

const desktopApi: FmdDesktopApi = {
  desktop: {
    async openUrl(url) {
      await ipcRenderer.invoke(DESKTOP_OPEN_URL_CHANNEL, url)
    },
    async openDirInExplorer(path) {
      await ipcRenderer.invoke(DESKTOP_OPEN_DIR_CHANNEL, path)
    },
    clipboardWriteText(text) {
      ipcRenderer.send(DESKTOP_CLIPBOARD_WRITE_CHANNEL, text)
    },
    clipboardReadText() {
      return ipcRenderer.sendSync(DESKTOP_CLIPBOARD_READ_CHANNEL) as string
    },
  },
}

const envApi: FmdEnvApi = {
  env: {
    platform: process.platform,
    arch: process.arch,
    appVersion: __APP_VERSION__,
    isProd: process.env.NODE_ENV === 'production',
  },
}

const api: FmdHttpApi & FmdCodecApi & FmdFsApi & FmdLibraryApi & FmdDownloadApi & FmdEnvApi & FmdIpcApi & FmdDesktopApi & FmdLocalApi = {
  ...httpApi,
  ...localApi,
  ...codecApi,
  ...fsApi,
  ...libraryApi,
  ...downloadApi,
  ...envApi,
  ...ipcApi,
  ...desktopApi,
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('fmd', api)
} else {
  ;(window as unknown as { fmd: typeof api }).fmd = api
}
