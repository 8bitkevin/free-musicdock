declare namespace FMD {
  interface IpcRendererEvent {
    event: Electron.IpcRendererEvent
  }
  interface IpcRendererEventParams<T> {
    event: Electron.IpcRendererEvent
    params: T
  }
  type IpcRendererEventListener = (params: FMD.IpcRendererEvent) => unknown
  type IpcRendererEventListenerParams<T> = (params: FMD.IpcRendererEventParams<T>) => unknown

}
