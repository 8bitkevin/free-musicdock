// 将 SyncEngine 的待同步队列持久化到 SQLite sync_oplog，重启后可继续离线同步。

import { SyncEngine } from '@domain/sync/engine'
import { decodeHlc, encodeHlc } from '@domain/sync/hlc'
import type { SyncOp, SyncOpKind } from '@domain/sync/oplog'
import type { SyncOplogRepository } from '@root/infrastructure/sqlite/repositories/syncOplog'

const parsePayload = <T>(text: string): T | undefined => {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed === null ? undefined : parsed as T
  } catch {
    return undefined
  }
}

export class PersistentSyncQueue<T = unknown> {
  private readonly seqByOp = new Map<string, number>()

  constructor(
    private readonly repository: SyncOplogRepository,
    private readonly deviceId: string,
    private readonly engine: SyncEngine<T>,
  ) {}

  async restore(): Promise<void> {
    const ops: SyncOp<T>[] = []
    const pageSize = 500
    let sinceSeq = 0
    while (true) {
      const rows = await this.repository.listSince(this.deviceId, sinceSeq, pageSize)
      for (const row of rows) {
        const hlc = decodeHlc(row.hlc)
        if (!hlc) continue
        ops.push({
          id: `${this.deviceId}:${row.seq}`,
          entity: row.entity,
          entityId: row.entity_id,
          kind: row.op as SyncOpKind,
          hlc,
          payload: parsePayload<T>(row.payload),
        })
        this.seqByOp.set(`${this.deviceId}:${row.seq}`, row.seq)
      }
      const lastSeq = rows.at(-1)?.seq
      if (rows.length < pageSize || lastSeq == null) break
      sinceSeq = lastSeq
    }
    this.engine.restore(ops)
  }

  private async persist(op: SyncOp<T>): Promise<void> {
    const [seq] = await this.repository.append(this.deviceId, [{
      hlc: encodeHlc(op.hlc),
      entity: op.entity,
      entityId: op.entityId,
      op: op.kind,
      payload: JSON.stringify(op.payload ?? null),
    }])
    if (seq != null) this.seqByOp.set(op.id, seq)
  }

  async set(entity: string, entityId: string, value: T): Promise<SyncOp<T>> {
    const op = this.engine.set(entity, entityId, value)
    await this.persist(op)
    return op
  }

  async delete(entity: string, entityId: string): Promise<SyncOp<T>> {
    const op = this.engine.delete(entity, entityId)
    await this.persist(op)
    return op
  }

  pendingOps(): SyncOp<T>[] {
    return this.engine.exportPending()
  }

  /** 当前完整状态转为可兼容旧客户端的 operations，避免覆盖尚未拉取的增量。 */
  snapshotOps(): SyncOp<T>[] {
    return this.engine.snapshot().map(entry => ({
      id: `${this.deviceId}:snapshot:${encodeURIComponent(entry.entity)}:${encodeURIComponent(entry.entityId)}`,
      entity: entry.entity,
      entityId: entry.entityId,
      kind: entry.value == null ? 'delete' : 'set',
      hlc: entry.hlc,
      payload: entry.value ?? undefined,
    }))
  }

  async acknowledge(opIds: string[]): Promise<void> {
    if (!opIds.length) return
    const confirmedSeqs: number[] = []
    for (const id of opIds) {
      const seq = this.seqByOp.get(id)
      if (seq != null) confirmedSeqs.push(seq)
      this.seqByOp.delete(id)
    }
    this.engine.acknowledge(opIds)
    await this.repository.remove(this.deviceId, confirmedSeqs)
  }

  receive(ops: SyncOp<T>[]): ReturnType<SyncEngine<T>['receive']> {
    return this.engine.receive(ops)
  }

  get(entity: string, entityId: string): ReturnType<SyncEngine<T>['get']> {
    return this.engine.get(entity, entityId)
  }
}
