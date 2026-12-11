// IPC 发送方校验：只接受应用自身渲染页面与自定义源宿主窗口。

import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { isTrustedRendererUrl } from '@shared/contracts/ipc'

const userApiWebContentsIds = new Set<number>()

export const registerUserApiWebContents = (id: number): void => {
  userApiWebContentsIds.add(id)
}

export const unregisterUserApiWebContents = (id: number): void => {
  userApiWebContentsIds.delete(id)
}

export const isUserApiWebContents = (id: number): boolean => userApiWebContentsIds.has(id)

export const isTrustedIpcSender = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
  if (isUserApiWebContents(event.sender.id)) return true
  const frameUrl = event.senderFrame?.url
  const url = frameUrl || event.sender.getURL()
  return isTrustedRendererUrl(url, process.env.ELECTRON_RENDERER_URL)
}
