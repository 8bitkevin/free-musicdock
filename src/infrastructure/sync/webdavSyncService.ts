// 基于 WebDAV 的设备间 oplog 交换：每台设备只写自己的文件，读取对端文件后按 HLC/LWW 合并。
// 不依赖 Electron，便于用本地 HTTP 服务或内存适配器做端到端测试。

import { compareHlc } from '@domain/sync/hlc'
import type { SyncConflict, SyncOp } from '@domain/sync/oplog'
import type { SyncConflictRepository } from '@root/infrastructure/sqlite/repositories/syncConflict'
import type { PersistentSyncQueue } from './persistentQueue'
import type { WebDavStore } from './webdav'

export interface RemoteDeviceOps<T> {
  version: 1
  deviceId: string
  updatedAt: number
  ops: SyncOp<T>[]
}

export interface SyncRoundResult<T> {
  ok: boolean
  pushed: number
  conflicts: SyncConflict<T>[]
  error?: string
}

export interface WebDavSyncServiceOptions<T = unknown> {
  /** WebDAV 根目录下的相对前缀，默认 free-musicdock/sync。 */
  prefix?: string
  /** 提供后会把可见冲突写入 sync_conflict，供诊断页展示。 */
  conflicts?: SyncConflictRepository
  /** 拉取到对端操作后回调，供产品侧把最终值写回本地数据。 */
  onRemoteOps?: (ops: SyncOp<T>[]) => void
}

export class WebDavSyncService<T = unknown> {
  private readonly prefix: string
  private readonly conflicts?: SyncConflictRepository
  private readonly onRemoteOps?: (ops: SyncOp<T>[]) => void

  constructor(
    private readonly store: WebDavStore,
    private readonly queue: PersistentSyncQueue<T>,
    private readonly deviceId: string,
    options: WebDavSyncServiceOptions<T> = {},
  ) {
    this.prefix = (options.prefix ?? 'free-musicdock/sync').replace(/^\/+|\/+$/g, '')
    this.conflicts = options.conflicts
    this.onRemoteOps = options.onRemoteOps
  }

  private devicePath(deviceId: string): string {
    return `${this.prefix}/devices/${deviceId}.json`
  }

  /** 通过 WebDAV 目录列表发现其他设备（不含自身）。 */
  async discoverPeers(): Promise<string[]> {
    const names = await this.store.list(`${this.prefix}/devices`)
    const peers = new Set<string>()
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      const deviceId = name.slice(0, -'.json'.length)
      if (deviceId && deviceId !== this.deviceId) peers.add(deviceId)
    }
    return [...peers].sort()
  }

  /** 有增量时上传当前完整状态，成功后只确认本次 pending。 */
  async push(now = Date.now()): Promise<number> {
    const pendingOps = this.queue.pendingOps()
    if (!pendingOps.length) return 0
    const payload: RemoteDeviceOps<T> = {
      version: 1,
      deviceId: this.deviceId,
      updatedAt: now,
      ops: this.queue.snapshotOps(),
    }
    await this.store.put(this.devicePath(this.deviceId), JSON.stringify(payload))
    await this.queue.acknowledge(pendingOps.map(op => op.id))
    return pendingOps.length
  }

  /** 读取对端设备文件并应用；返回所有可见冲突。 */
  async pull(peerIds: string[]): Promise<SyncConflict<T>[]> {
    const conflicts: SyncConflict<T>[] = []
    for (const peerId of peerIds) {
      if (!peerId || peerId === this.deviceId) continue
      const text = await this.store.get(this.devicePath(peerId))
      if (!text) continue
      let payload: RemoteDeviceOps<T>
      try {
        payload = JSON.parse(text) as RemoteDeviceOps<T>
      } catch {
        continue
      }
      if (payload.version !== 1 || !Array.isArray(payload.ops)) continue
      const changedOps = payload.ops.filter(op => {
        const current = this.queue.get(op.entity, op.entityId)
        return !current || compareHlc(op.hlc, current.hlc) > 0
      })
      conflicts.push(...this.queue.receive(payload.ops))
      this.onRemoteOps?.(changedOps)
    }
    if (conflicts.length) await this.conflicts?.record(this.deviceId, conflicts)
    return conflicts
  }

  /** 一轮同步：先推送本地 oplog，再拉取对端。未指定 peerIds 时自动发现对端；失败时保留 pending，等待下次重试。 */
  async sync(peerIds?: string[], now = Date.now()): Promise<SyncRoundResult<T>> {
    try {
      const peers = peerIds ?? await this.discoverPeers()
      const pushed = await this.push(now)
      const conflicts = await this.pull(peers)
      return { ok: true, pushed, conflicts }
    } catch (err) {
      return {
        ok: false,
        pushed: 0,
        conflicts: [],
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }
}
