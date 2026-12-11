// 桌面能力（打开链接/目录、剪贴板）的 Main 侧实现。

import { clipboard, ipcMain, shell } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import {
  DESKTOP_CLIPBOARD_READ_CHANNEL,
  DESKTOP_CLIPBOARD_WRITE_CHANNEL,
  DESKTOP_OPEN_DIR_CHANNEL,
  DESKTOP_OPEN_URL_CHANNEL,
} from '@shared/desktop'

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(DESKTOP_OPEN_URL_CHANNEL, async(event, url: unknown) => {
    if (!isTrustedIpcSender(event)) return
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return
    await shell.openExternal(url)
  })

  ipcMain.handle(DESKTOP_OPEN_DIR_CHANNEL, (event, path: unknown) => {
    if (!isTrustedIpcSender(event)) return
    if (typeof path !== 'string' || !path) return
    shell.showItemInFolder(path)
  })

  ipcMain.on(DESKTOP_CLIPBOARD_WRITE_CHANNEL, (event, text: unknown) => {
    if (!isTrustedIpcSender(event)) return
    if (typeof text !== 'string') return
    clipboard.writeText(text)
  })

  ipcMain.on(DESKTOP_CLIPBOARD_READ_CHANNEL, event => {
    event.returnValue = isTrustedIpcSender(event) ? clipboard.readText() : ''
  })
}
