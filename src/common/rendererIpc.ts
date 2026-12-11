// 渲染层 IPC 适配层：通过 preload 暴露的类型化 IPC 桥调用，channel 限定为 IpcChannel。
import type { IpcChannel } from '@shared/contracts/ipc'

type Listener = (...args: never[]) => unknown

const listenerMap = new Map<string, Map<Listener, () => void>>()

const getListenerMap = (name: string) => {
  let map = listenerMap.get(name)
  if (!map) {
    map = new Map()
    listenerMap.set(name, map)
  }
  return map
}

const createEvent = (params: unknown): { event: Electron.IpcRendererEvent, params: unknown } => {
  return {
    // 桥接后不再持有原始 Electron 事件，仅保留 params
    event: undefined as unknown as Electron.IpcRendererEvent,
    params,
  }
}

export function rendererSend(name: IpcChannel): void
export function rendererSend<T>(name: IpcChannel, params: T): void
export function rendererSend<T>(name: IpcChannel, params?: T): void {
  window.fmd.ipc.send(name, params)
}

export async function rendererInvoke(name: IpcChannel): Promise<void>
export async function rendererInvoke<V>(name: IpcChannel): Promise<V>
export async function rendererInvoke<T>(name: IpcChannel, params: T): Promise<void>
export async function rendererInvoke<T, V>(name: IpcChannel, params: T): Promise<V>
export async function rendererInvoke<T, V>(name: IpcChannel, params?: T): Promise<V> {
  return await window.fmd.ipc.invoke(name, params) as V
}

export function rendererOn(name: IpcChannel, listener: FMD.IpcRendererEventListener): void
export function rendererOn<T>(name: IpcChannel, listener: FMD.IpcRendererEventListenerParams<T>): void
export function rendererOn<T>(name: IpcChannel, listener: FMD.IpcRendererEventListenerParams<T>): void {
  const wrapped = (params: unknown) => {
    ;(listener as (value: { event: Electron.IpcRendererEvent, params: unknown }) => unknown)(createEvent(params))
  }
  const off = window.fmd.ipc.on(name, wrapped)
  getListenerMap(name).set(listener as Listener, off)
}

export function rendererOnce(name: IpcChannel, listener: FMD.IpcRendererEventListener): void
export function rendererOnce<T>(name: IpcChannel, listener: FMD.IpcRendererEventListenerParams<T>): void
export function rendererOnce<T>(name: IpcChannel, listener: FMD.IpcRendererEventListenerParams<T>): void {
  const wrapped = (params: unknown) => {
    ;(listener as (value: { event: Electron.IpcRendererEvent, params: unknown }) => unknown)(createEvent(params))
  }
  window.fmd.ipc.once(name, wrapped)
}

export const rendererOff = (name: IpcChannel, listener: Listener) => {
  const map = listenerMap.get(name)
  const off = map?.get(listener)
  off?.()
  map?.delete(listener)
}

export const rendererOffAll = (name: IpcChannel) => {
  const map = listenerMap.get(name)
  if (!map) return
  for (const off of map.values()) off()
  map.clear()
}
