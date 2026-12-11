// 渲染层文件能力的 Main 侧入口：校验入参、路径白名单并注册 IPC。

import { app, ipcMain } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import { FS_REQUEST_CHANNEL, normalizeFsRequest, type FmdFsRequest, type FmdFsResult } from '@shared/fs'
import { runFsRequest } from './operations'
import { isPathAllowed } from './policy'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

// 渲染层默认可读写的目录：应用数据、下载与音乐库。
const fsRoots = (): string[] => {
  return (['userData', 'downloads', 'music'] as const).flatMap(name => {
    try {
      return [app.getPath(name)]
    } catch {
      return []
    }
  })
}

// exists 只返回布尔值，不读取内容；其余操作必须落在白名单目录或用户授权路径内。
const isRequestAllowed = (request: FmdFsRequest): boolean => {
  if (request.op === 'exists') return true
  const roots = fsRoots()
  if (request.op === 'copy' || request.op === 'move') {
    return isPathAllowed(request.source, roots) && isPathAllowed(request.target, roots)
  }
  return isPathAllowed(request.path, roots)
}

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(FS_REQUEST_CHANNEL, (event, payload: unknown): Promise<FmdFsResult> => {
    if (!isTrustedIpcSender(event)) return Promise.resolve({ ok: false, error: 'Untrusted IPC sender' })
    try {
      const request = normalizeFsRequest(payload)
      if (!isRequestAllowed(request)) {
        return Promise.resolve({ ok: false, error: 'File access is not allowed' })
      }
      return runFsRequest(request)
    } catch (err) {
      return Promise.resolve({ ok: false, error: toErrorMessage(err) })
    }
  })
}
