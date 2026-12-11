// 渲染层编解码能力的 Main 侧入口：校验入参并注册 IPC。
// zlib 解压走异步 invoke；crypto 多为同步签名逻辑且数据量小，走 sendSync。

import { ipcMain } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import {
  CRYPTO_SYNC_CHANNEL,
  ZLIB_DEFLATE_CHANNEL,
  ZLIB_INFLATE_CHANNEL,
  normalizeCryptoRequest,
  normalizeInflateRequest,
  type NormalizedCryptoRequest,
} from '@shared/codec'
import { deflateBuffer, inflateBuffer, runCrypto } from './operations'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(ZLIB_INFLATE_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) return { ok: false, error: 'Untrusted IPC sender' }
    try {
      return inflateBuffer(normalizeInflateRequest(payload))
    } catch (err) {
      return Promise.resolve({ ok: false, error: toErrorMessage(err) })
    }
  })

  ipcMain.handle(ZLIB_DEFLATE_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) return { ok: false, error: 'Untrusted IPC sender' }
    try {
      return deflateBuffer(normalizeInflateRequest(payload))
    } catch (err) {
      return Promise.resolve({ ok: false, error: toErrorMessage(err) })
    }
  })

  ipcMain.on(CRYPTO_SYNC_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) {
      event.returnValue = { ok: false, error: 'Untrusted IPC sender' }
      return
    }
    let request: NormalizedCryptoRequest
    try {
      request = normalizeCryptoRequest(payload)
    } catch (err) {
      event.returnValue = { ok: false, error: toErrorMessage(err) }
      return
    }
    event.returnValue = runCrypto(request)
  })
}
