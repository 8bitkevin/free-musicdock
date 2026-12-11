// 类型化 IPC 桥：channel 限定为共享契约中的 IpcChannel，不再接受任意字符串。

import type { IpcChannel } from './contracts/ipc'

export interface FmdIpcApi {
  ipc: {
    send: (channel: IpcChannel, params?: unknown) => void
    invoke: (channel: IpcChannel, params?: unknown) => Promise<unknown>
    on: (channel: IpcChannel, listener: (params: unknown) => void) => () => void
    once: (channel: IpcChannel, listener: (params: unknown) => void) => void
  }
}
