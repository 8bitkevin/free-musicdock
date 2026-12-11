// 下载能力的 Main 侧入口：校验入参、注册 IPC，并把任务事件转发到渲染层。

import { BrowserWindow, ipcMain } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import {
  DOWNLOAD_ACTION_CHANNEL,
  DOWNLOAD_REQUEST_CHANNEL,
  normalizeDownloadRequest,
  type DownloadActionEvent,
  type FmdDownloadResult,
} from '@shared/download'
import { writeMeta } from './common'
import {
  createDownloadTasks,
  pauseTask,
  removeTask,
  setActionEmitter,
  startTask,
  updateUrl,
} from './download'
import { saveLrc } from './utils'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

const sendAction = (id: string, action: DownloadActionEvent['action']) => {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(DOWNLOAD_ACTION_CHANNEL, { id, action })
  }
}

setActionEmitter(sendAction)

const handleRequest = async(payload: unknown): Promise<FmdDownloadResult> => {
  let request
  try {
    request = normalizeDownloadRequest(payload)
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }

  try {
    switch (request.op) {
      case 'create-tasks':
        return {
          ok: true,
          value: createDownloadTasks(
            request.list,
            request.quality,
            request.fileNameFormat,
            request.qualityList,
            request.listId,
          ),
        }
      case 'start':
        await startTask(request.downloadInfo, request.savePath, request.skipExistFile, request.proxy)
        return { ok: true, value: null }
      case 'pause':
        await pauseTask(request.id)
        return { ok: true, value: null }
      case 'remove':
        await removeTask(request.id)
        return { ok: true, value: null }
      case 'update-url':
        await updateUrl(request.id, request.url)
        return { ok: true, value: null }
      case 'write-meta':
        await writeMeta(request.info, request.lyric, request.proxy)
        return { ok: true, value: null }
      case 'save-lrc':
        await saveLrc(request.lrcData, request.info)
        return { ok: true, value: null }
      default:
        return { ok: false, error: 'Unsupported download operation' }
    }
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }
}

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(DOWNLOAD_REQUEST_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) return { ok: false, error: 'Untrusted IPC sender' }
    return handleRequest(payload)
  })
}
