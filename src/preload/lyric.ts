// 桌面歌词专用 preload：只暴露歌词 IPC，不提供文件、网络、数据库或主窗口能力。

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { WIN_LYRIC_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { isIpcResult } from '@shared/contracts/ipc'
import type { FmdIpcApi } from '@shared/ipcBridge'
import { assertLyricIpcChannel } from '@shared/lyricIpc'

const unwrapIpcResult = (raw: unknown): unknown => {
  if (!isIpcResult(raw)) return raw
  if (raw.ok) return raw.value
  throw new Error(raw.error)
}

const api: FmdIpcApi = {
  ipc: {
    send(channel, params) {
      ipcRenderer.send(assertLyricIpcChannel(channel), params)
    },
    invoke(channel, params) {
      return ipcRenderer.invoke(assertLyricIpcChannel(channel), params).then(unwrapIpcResult)
    },
    on(channel, listener) {
      const name = assertLyricIpcChannel(channel)
      const handler = (_event: IpcRendererEvent, params: unknown) => listener(params)
      ipcRenderer.on(name, handler)
      return () => {
        ipcRenderer.removeListener(name, handler)
      }
    },
    once(channel, listener) {
      const name = assertLyricIpcChannel(channel)
      ipcRenderer.once(name, (_event, params: unknown) => listener(params))
    },
  },
}

// MessagePort 不能穿过 contextBridge，沿用窗口内 postMessage 转交，不向渲染层暴露 ipcRenderer。
ipcRenderer.on(WIN_LYRIC_RENDERER_EVENT_NAME.provide_main_window_channel, event => {
  const [port] = event.ports
  if (!port) return
  window.postMessage({ __fmdDesktopLyricPort: true }, '*', [port as unknown as Transferable])
})

contextBridge.exposeInMainWorld('fmd', api)
