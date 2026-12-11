// 渲染层文件能力的 Main 侧入口：校验入参并注册 IPC。

import { ipcMain } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import { FS_REQUEST_CHANNEL, normalizeFsRequest, type FmdFsResult } from '@shared/fs'
import { runFsRequest } from './operations'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(FS_REQUEST_CHANNEL, (event, payload: unknown): Promise<FmdFsResult> => {
    if (!isTrustedIpcSender(event)) return Promise.resolve({ ok: false, error: 'Untrusted IPC sender' })
    try {
      return runFsRequest(normalizeFsRequest(payload))
    } catch (err) {
      return Promise.resolve({ ok: false, error: toErrorMessage(err) })
    }
  })
}
