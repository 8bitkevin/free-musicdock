// 离线优先的同步引擎：本地写入先入 oplog，联网后与远端交换并按 HLC/LWW 合并。
// 纯 Domain 实现：传输层通过导出/确认 oplog 接入，不依赖 Electron/Node。

import { HybridLogicalClock, type Hlc, type NowProvider } from './hlc'
import {
  applySyncOps,
  dedupeSyncOps,
  entityKey,
  sortSyncOps,
  type EntityState,
  type SyncConflict,
  type SyncOp,
} from './oplog'

export interface SyncEngineOptions<T> {
  nodeId: string
  now?: NowProvider
  isEqual?: (a: T, b: T) => boolean
}

export class SyncEngine<T = unknown> {
  private readonly clock: HybridLogicalClock
  private readonly state = new Map<string, EntityState<T>>()
  private readonly pending = new Map<string, SyncOp<T>>()
  private readonly isEqual: (a: T, b: T) => boolean
  private seq = 0
  private readonly nodeId: string

  constructor(options: SyncEngineOptions<T>) {
    this.nodeId = options.nodeId
    this.clock = new HybridLogicalClock(options.nodeId, options.now)
    this.isEqual = options.isEqual ?? ((a, b) => Object.is(a, b))
  }

  private nextOp(entity: string, entityId: string, kind: SyncOp<T>['kind'], value?: T): SyncOp<T> {
    this.seq += 1
    const hlc = this.clock.now()
    return {
      id: `${this.nodeId}:${this.seq}`,
      entity,
      entityId,
      kind,
      hlc,
      payload: value,
    }
  }

  private record(op: SyncOp<T>): SyncConflict<T>[] {
    const conflicts = applySyncOps(this.state, [op], this.isEqual)
    this.pending.set(op.id, op)
    return conflicts
  }

  /** 本地写入，立即生效并进入待同步队列。 */
  set(entity: string, entityId: string, value: T): SyncOp<T> {
    const op = this.nextOp(entity, entityId, 'set', value)
    this.record(op)
    return op
  }

  /** 本地删除，使用 tombstone。 */
  delete(entity: string, entityId: string): SyncOp<T> {
    const op = this.nextOp(entity, entityId, 'delete')
    this.record(op)
    return op
  }

  /** 待同步操作（离线时持续累积）。 */
  exportPending(): SyncOp<T>[] {
    return Array.from(this.pending.values())
  }

  pendingCount(): number {
    return this.pending.size
  }

  /** 远端已确认，移出待同步队列。 */
  acknowledge(opIds: string[]): void {
    for (const id of opIds) this.pending.delete(id)
  }

  /** 接收远端操作：推进本地 HLC，应用并返回可见冲突。 */
  receive(ops: SyncOp<T>[]): SyncConflict<T>[] {
    for (const op of ops) this.clock.receive(op.hlc)
    return applySyncOps(this.state, ops, this.isEqual)
  }

  /**
   * 从持久化 oplog 恢复待同步操作；同时推进 HLC 与本地序号，避免重启后生成重复 id。
   */
  restore(ops: SyncOp<T>[]): SyncConflict<T>[] {
    const ordered = sortSyncOps(dedupeSyncOps(ops))
    const prefix = `${this.nodeId}:`
    for (const op of ordered) {
      this.clock.receive(op.hlc)
      if (op.id.startsWith(prefix)) {
        const parsed = Number.parseInt(op.id.slice(prefix.length), 10)
        if (Number.isFinite(parsed) && parsed > this.seq) this.seq = parsed
      }
      this.pending.set(op.id, op)
    }
    return applySyncOps(this.state, ordered, this.isEqual)
  }

  get(entity: string, entityId: string): { value: T | null, hlc: Hlc } | null {
    const entry = this.state.get(entityKey(entity, entityId))
    return entry ? { value: entry.value, hlc: entry.hlc } : null
  }

  snapshot(): Array<{ entity: string, entityId: string, value: T | null, hlc: Hlc }> {
    return Array.from(this.state.entries()).map(([key, entry]) => {
      const [entity, entityId] = key.split('\u0000')
      return {
        entity: entity ?? '',
        entityId: entityId ?? '',
        value: entry.value,
        hlc: entry.hlc,
      }
    })
  }
}
