import { ipcMain } from 'electron'
import { ipcErr, ipcOk, parseIpcPayload } from '@shared/contracts/ipc'
import { isTrustedIpcSender } from '@main/ipc/sender'

type PayloadCheck = { ok: true, value: unknown } | { ok: false, error: string }

const checkPayload = (name: string, event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, params: unknown): PayloadCheck => {
  if (!isTrustedIpcSender(event)) return { ok: false, error: `Blocked IPC sender for ${name}` }
  const parsed = parseIpcPayload(name, params)
  if (!parsed.ok) console.warn(parsed.error)
  return parsed
}

export function mainOn(name: string, listener: FMD.IpcMainEventListener): void
export function mainOn<T>(name: string, listener: FMD.IpcMainEventListenerParams<T>): void
export function mainOn<T>(name: string, listener: FMD.IpcMainEventListenerParams<T>): void {
  ipcMain.on(name, (event, params) => {
    const checked = checkPayload(name, event, params)
    if (!checked.ok) return
    listener({ event, params: checked.value as T })
  })
}

export function mainOnce(name: string, listener: FMD.IpcMainEventListener): void
export function mainOnce<T>(name: string, listener: FMD.IpcMainEventListenerParams<T>): void
export function mainOnce<T>(name: string, listener: FMD.IpcMainEventListenerParams<T>): void {
  ipcMain.once(name, (event, params) => {
    const checked = checkPayload(name, event, params)
    if (!checked.ok) return
    listener({ event, params: checked.value as T })
  })
}

export const mainOff = (name: string, listener: (...args: never[]) => void) => {
  ipcMain.removeListener(name, listener as (...args: unknown[]) => void)
}

export const mainOffAll = (name: string) => {
  ipcMain.removeAllListeners(name)
}

export function mainHandle(name: string, listener: FMD.IpcMainInvokeEventListener): void
export function mainHandle<T>(name: string, listener: FMD.IpcMainInvokeEventListenerParams<T>): void
export function mainHandle<V>(name: string, listener: FMD.IpcMainInvokeEventListenerValue<V>): void
export function mainHandle<T, V>(name: string, listener: FMD.IpcMainInvokeEventListenerParamsValue<T, V>): void
export function mainHandle<T, V>(name: string, listener: FMD.IpcMainInvokeEventListenerParamsValue<T, V>): void {
  ipcMain.handle(name, async(event, params) => {
    const checked = checkPayload(name, event, params)
    if (!checked.ok) return ipcErr(checked.error)
    try {
      const value = await listener({ event, params: checked.value as T })
      return ipcOk(value)
    } catch (err) {
      return ipcErr(err)
    }
  })
}

export function mainHandleOnce(name: string, listener: FMD.IpcMainInvokeEventListener): void
export function mainHandleOnce<T>(name: string, listener: FMD.IpcMainInvokeEventListenerParams<T>): void
export function mainHandleOnce<V>(name: string, listener: FMD.IpcMainInvokeEventListenerValue<V>): void
export function mainHandleOnce<T, V>(name: string, listener: FMD.IpcMainInvokeEventListenerParamsValue<T, V>): void
export function mainHandleOnce<T, V>(name: string, listener: FMD.IpcMainInvokeEventListenerParamsValue<T, V>): void {
  ipcMain.handleOnce(name, async(event, params) => {
    const checked = checkPayload(name, event, params)
    if (!checked.ok) return ipcErr(checked.error)
    try {
      const value = await listener({ event, params: checked.value as T })
      return ipcOk(value)
    } catch (err) {
      return ipcErr(err)
    }
  })
}
export const mainHandleRemove = (name: string) => {
  ipcMain.removeHandler(name)
}

export function mainSend(window: Electron.BrowserWindow, name: string): void
export function mainSend<T>(window: Electron.BrowserWindow, name: string, params: T): void
export function mainSend<T>(window: Electron.BrowserWindow, name: string, params?: T): void {
  window.webContents.send(name, params)
}
