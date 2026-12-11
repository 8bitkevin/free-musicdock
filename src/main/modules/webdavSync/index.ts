// 产品侧 WebDAV 同步：把可同步设置与“我的列表”接入 HLC/LWW oplog。
// 同步状态与冲突通过 IPC 暴露给设置页，冲突同时落库供诊断页展示。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { BrowserWindow } from 'electron'
import { LIST_IDS } from '@common/constants'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { mainHandle } from '@common/mainIpc'
import { log } from '@common/utils/node'
import { SyncEngine } from '@domain/sync/engine'
import { decodeHlc, encodeHlc } from '@domain/sync/hlc'
import type { SyncOp } from '@domain/sync/oplog'
import {
  createRepositories,
  type Repositories,
} from '@root/infrastructure/sqlite'
import { PersistentSyncQueue } from '@root/infrastructure/sync/persistentQueue'
import { WebDavStore } from '@root/infrastructure/sync/webdav'
import { WebDavSyncService } from '@root/infrastructure/sync/webdavSyncService'
import { createWebDavHttp } from '@main/modules/sync/v2/webdavHttp'
import { getV3Kysely } from '@main/utils/v3db'
import { redactDiagnosticText, truncateDiagnosticText } from '@shared/diagnostics'
import {
  buildWebDavAuthHeader,
  isSyncableSettingKey,
  isWebDavUrlValid,
  normalizeWebDavRoot,
  type WebDavConnectionParams,
  type WebDavConnectionResult,
  type WebDavSyncStatus,
} from '@shared/syncWebdav'

type SyncValue = unknown

interface SettingSyncPayload {
  value: unknown
}

interface ListSyncPayload {
  info: FMD.List.UserListInfo | null
  musics: FMD.Music.MusicInfo[]
  position: number
}

interface StateFileEntry {
  entity: string
  entityId: string
  value: unknown
  hlc: string
}

interface StateFile {
  version: number
  deviceId: string
  entries: StateFileEntry[]
}

const SYNC_INTERVAL_MS = 60_000
const LIST_DEBOUNCE_MS = 1_500
const STATE_VERSION = 1
const WEBDAV_CONFIG_KEYS: Array<keyof FMD.AppSetting> = [
  'sync.webdav.enable',
  'sync.webdav.url',
  'sync.webdav.username',
  'sync.webdav.password',
  'sync.webdav.root',
]

let repositories: Repositories | null = null
let engine: SyncEngine<SyncValue> | null = null
let queue: PersistentSyncQueue<SyncValue> | null = null
let service: WebDavSyncService<SyncValue> | null = null
let deviceId = ''
let interval: NodeJS.Timeout | null = null
let listTimer: NodeJS.Timeout | null = null
let applyingRemote = false
let syncing = false
let started = false
let startToken = 0
const remoteKeys = new Set<string>()

let status: WebDavSyncStatus = {
  enabled: false,
  configured: false,
  lastSyncAt: 0,
  lastError: null,
  pending: 0,
  peers: [],
  conflicts: 0,
}

const statePath = (): string => path.join(global.fmdDataPath, 'webdav-sync-state.json')

const sanitizeError = (err: unknown): string => {
  const message = err instanceof Error ? err.message : String(err)
  return truncateDiagnosticText(redactDiagnosticText(message, os.homedir()), 300)
}

const emitStatus = (): void => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    win.webContents.send(WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_status_change, status)
  }
}

const refreshStatusCounters = async(): Promise<void> => {
  status.pending = queue?.pendingOps().length ?? 0
  status.conflicts = await repositories?.syncConflicts.count() ?? status.conflicts
}

const ensureDeviceId = (): string => {
  if (deviceId) return deviceId
  const saved = global.fmd.appSetting['sync.webdav.deviceId']
  if (saved) {
    deviceId = saved
    return deviceId
  }
  deviceId = randomUUID()
  global.fmd.appSetting['sync.webdav.deviceId'] = deviceId
  global.fmd.event_app.update_config({ 'sync.webdav.deviceId': deviceId })
  return deviceId
}

const saveState = async(): Promise<void> => {
  if (!engine || !deviceId) return
  const file: StateFile = {
    version: STATE_VERSION,
    deviceId,
    entries: engine.snapshot().map(entry => ({
      entity: entry.entity,
      entityId: entry.entityId,
      value: entry.value,
      hlc: encodeHlc(entry.hlc),
    })),
  }
  try {
    await fs.promises.writeFile(statePath(), JSON.stringify(file), 'utf8')
  } catch (err) {
    log.error('Failed to save WebDAV sync state:', err)
  }
}

const loadState = async(): Promise<boolean> => {
  if (!engine || !deviceId) return false
  try {
    const raw = JSON.parse(await fs.promises.readFile(statePath(), 'utf8')) as Partial<StateFile>
    if (raw.version !== STATE_VERSION || raw.deviceId !== deviceId || !Array.isArray(raw.entries)) return false
    const ops: SyncOp<SyncValue>[] = []
    raw.entries.forEach((entry, index) => {
      const hlc = decodeHlc(entry.hlc)
      if (!hlc) return
      ops.push({
        id: `${deviceId}:restored:${index}`,
        entity: entry.entity,
        entityId: entry.entityId,
        kind: entry.value == null ? 'delete' : 'set',
        hlc,
        payload: entry.value ?? undefined,
      })
    })
    // 只恢复状态，不进入待同步队列，避免每次启动重复上传旧数据。
    engine.receive(ops)
    return true
  } catch {
    // 首次运行或状态文件损坏时从空状态开始。
    return false
  }
}

const enqueueSetting = async(key: keyof FMD.AppSetting, value: unknown): Promise<void> => {
  if (!queue || !isSyncableSettingKey(key)) return
  const payload: SettingSyncPayload = { value }
  const existing = queue.get('setting', key)
  if (existing && JSON.stringify(existing.value) === JSON.stringify(payload)) return
  await queue.set('setting', key, payload)
}

const enqueueAllSettings = async(): Promise<void> => {
  for (const key of Object.keys(global.fmd.appSetting) as Array<keyof FMD.AppSetting>) {
    if (!isSyncableSettingKey(key)) continue
    await enqueueSetting(key, global.fmd.appSetting[key])
  }
  await saveState()
}

const enqueueList = async(info: FMD.List.UserListInfo, position: number): Promise<void> => {
  if (!queue) return
  const musics = await global.fmd.worker.dbService.getListMusics(info.id)
  const payload: ListSyncPayload = { info, musics, position }
  const existing = queue.get('list', info.id)
  if (existing && JSON.stringify(existing.value) === JSON.stringify(payload)) return
  await queue.set('list', info.id, payload)
}

const enqueueLoveList = async(): Promise<void> => {
  if (!queue) return
  const musics = await global.fmd.worker.dbService.getListMusics(LIST_IDS.LOVE)
  const payload: ListSyncPayload = { info: null, musics, position: -1 }
  const existing = queue.get('list', LIST_IDS.LOVE)
  if (existing && JSON.stringify(existing.value) === JSON.stringify(payload)) return
  await queue.set('list', LIST_IDS.LOVE, payload)
}

const enqueueAllLists = async(): Promise<void> => {
  if (!queue || !engine) return
  const lists = await global.fmd.worker.dbService.getAllUserList()
  const currentIds = new Set(lists.map(list => list.id))
  for (const [index, info] of lists.entries()) {
    await enqueueList(info, index)
  }
  await enqueueLoveList()
  currentIds.add(LIST_IDS.LOVE)

  const knownIds = engine.snapshot()
    .filter(entry => entry.entity === 'list' && entry.value != null)
    .map(entry => entry.entityId)
  for (const id of knownIds) {
    if (currentIds.has(id)) continue
    await queue.delete('list', id)
  }
  await saveState()
}

const applySetting = (key: string, value: unknown): void => {
  if (!isSyncableSettingKey(key)) return
  global.fmd.event_app.update_config({ [key]: value } as Partial<FMD.AppSetting>)
}

const applyList = async(entityId: string, payload: ListSyncPayload): Promise<void> => {
  if (entityId === LIST_IDS.LOVE) {
    await global.fmd.event_list.list_music_overwrite(LIST_IDS.LOVE, payload.musics, true)
    return
  }
  if (!payload.info) return
  const existing = (await global.fmd.worker.dbService.getAllUserList()).find(list => list.id === entityId)
  if (existing) {
    await global.fmd.event_list.list_update([payload.info], true)
  } else {
    await global.fmd.event_list.list_create(payload.position, [payload.info], true)
  }
  await global.fmd.event_list.list_music_overwrite(entityId, payload.musics, true)
}

const applyRemoteChanges = async(): Promise<void> => {
  if (!queue || !remoteKeys.size) return
  const keys = [...remoteKeys]
  remoteKeys.clear()
  applyingRemote = true
  try {
    for (const key of keys) {
      const [entity, entityId] = key.split('\u0000')
      if (!entity || !entityId) continue
      const entry = queue.get(entity, entityId)
      if (!entry || entry.value == null) {
        if (entity === 'list') {
          if (entityId === LIST_IDS.LOVE) await global.fmd.event_list.list_music_overwrite(LIST_IDS.LOVE, [], true)
          else await global.fmd.event_list.list_remove([entityId], true)
        }
        continue
      }
      if (entity === 'setting') {
        applySetting(entityId, (entry.value as SettingSyncPayload).value)
      } else if (entity === 'list') {
        await applyList(entityId, entry.value as ListSyncPayload)
      }
    }
  } finally {
    applyingRemote = false
  }
  await saveState()
}

const stop = (): void => {
  if (interval) clearInterval(interval)
  if (listTimer) clearTimeout(listTimer)
  interval = null
  listTimer = null
  service = null
  queue = null
  started = false
  status = { ...status, configured: false }
  emitStatus()
}

const start = async(): Promise<void> => {
  stop()
  const token = ++startToken
  const setting = global.fmd.appSetting
  status = {
    ...status,
    enabled: setting['sync.webdav.enable'],
    configured: false,
    lastError: null,
    peers: [],
  }
  if (!setting['sync.webdav.enable']) {
    emitStatus()
    return
  }
  const root = normalizeWebDavRoot(setting['sync.webdav.root'])
  if (!isWebDavUrlValid(setting['sync.webdav.url']) || root == null) {
    status.lastError = 'not-configured'
    emitStatus()
    return
  }
  const kysely = getV3Kysely()
  if (!kysely) {
    status.lastError = 'database-not-ready'
    emitStatus()
    return
  }
  try {
    repositories ??= createRepositories(kysely)
    const id = ensureDeviceId()
    const newEngine = new SyncEngine<SyncValue>({ nodeId: id })
    const newQueue = new PersistentSyncQueue(repositories.syncOplog, id, newEngine)
    await newQueue.restore()
    if (token !== startToken) return
    engine = newEngine
    const hasLocalState = await loadState()
    queue = newQueue
    service = new WebDavSyncService(
      new WebDavStore(setting['sync.webdav.url'].trim(), createWebDavHttp(15_000), buildWebDavAuthHeader(setting['sync.webdav.username'], setting['sync.webdav.password'])),
      newQueue,
      id,
      {
        prefix: root,
        conflicts: repositories.syncConflicts,
        onRemoteOps: ops => {
          for (const op of ops) remoteKeys.add(`${op.entity}\u0000${op.entityId}`)
        },
      },
    )
    status.configured = true
    started = true
    // 新设备首次启用时先拉取远端状态，避免用本地默认值覆盖其他设备的设置。
    if (!hasLocalState) {
      try {
        const peers = await service.discoverPeers()
        if (peers.length) {
          await service.pull(peers)
          await applyRemoteChanges()
        }
      } catch (err) {
        status.lastError = sanitizeError(err)
      }
      if (token !== startToken) return
    }
    await enqueueAllSettings()
    if (token !== startToken) return
    await enqueueAllLists()
    if (token !== startToken) return
    await refreshStatusCounters()
    emitStatus()
    interval = setInterval(() => { void runSync() }, SYNC_INTERVAL_MS)
    void runSync()
  } catch (err) {
    if (token !== startToken) return
    status.lastError = sanitizeError(err)
    status.configured = false
    started = false
    log.error('Failed to start WebDAV sync:', err)
    emitStatus()
  }
}

const runSync = async(): Promise<WebDavSyncStatus> => {
  if (syncing) return status
  if (!service || !queue) {
    if (global.fmd.appSetting['sync.webdav.enable']) await start()
    if (!service || !queue) return status
  }
  const active = service
  syncing = true
  try {
    const round = await active.sync()
    if (round.ok) {
      status.lastSyncAt = Date.now()
      status.lastError = null
      status.peers = await active.discoverPeers().catch(() => [])
      await applyRemoteChanges()
    } else {
      status.lastError = round.error ? sanitizeError(round.error) : 'sync-failed'
    }
    await refreshStatusCounters()
  } catch (err) {
    status.lastError = sanitizeError(err)
  } finally {
    syncing = false
    emitStatus()
  }
  return status
}

export const testWebDavConnection = async(params: WebDavConnectionParams): Promise<WebDavConnectionResult> => {
  if (!isWebDavUrlValid(params.url)) return { ok: false, peers: [], message: 'invalid-url' }
  const root = normalizeWebDavRoot(params.root)
  if (root == null) return { ok: false, peers: [], message: 'invalid-root' }
  const store = new WebDavStore(
    params.url.trim(),
    createWebDavHttp(10_000),
    buildWebDavAuthHeader(params.username, params.password),
  )
  try {
    const names = await store.list(`${root}/devices`)
    const peers = [...new Set(
      names
        .filter(name => name.endsWith('.json'))
        .map(name => name.slice(0, -'.json'.length))
        .filter(Boolean),
    )].sort()
    return { ok: true, peers, message: peers.length ? 'ok' : 'empty' }
  } catch (err) {
    return { ok: false, peers: [], message: sanitizeError(err) }
  }
}

const scheduleListSync = (): void => {
  if (!started || applyingRemote || !queue) return
  if (listTimer) clearTimeout(listTimer)
  listTimer = setTimeout(() => {
    listTimer = null
    void enqueueAllLists().catch(err => {
      log.error('Failed to enqueue lists for WebDAV sync:', err)
    })
  }, LIST_DEBOUNCE_MS)
}

export default () => {
  global.fmd.event_app.on('updated_config', (keys, setting) => {
    if (!applyingRemote && queue) {
      for (const key of keys) {
        if (!isSyncableSettingKey(key)) continue
        const value = setting[key]
        if (value === undefined) continue
        void enqueueSetting(key, value).catch(err => {
          log.error('Failed to enqueue setting for WebDAV sync:', err)
        })
      }
    }
    if (keys.some(key => WEBDAV_CONFIG_KEYS.includes(key))) void start()
  })
  global.fmd.event_list.on('list_changed', scheduleListSync)

  mainHandle<WebDavConnectionParams, WebDavConnectionResult>(
    WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_test,
    async({ params }) => testWebDavConnection(params),
  )
  mainHandle<never, WebDavSyncStatus>(WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_status, async() => {
    await refreshStatusCounters()
    return status
  })
  mainHandle<never, WebDavSyncStatus>(WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_sync, async() => runSync())

  void start()
}
