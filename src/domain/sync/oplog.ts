// 同步操作日志（oplog）：排序、去重与按实体应用。
// 纯 Domain 实现：用于离线重放与冲突可见性。

import { compareHlc, type Hlc } from './hlc'

export type SyncOpKind = 'set' | 'delete'

export interface SyncOp<T = unknown> {
  id: string
  entity: string
  entityId: string
  kind: SyncOpKind
  hlc: Hlc
  payload?: T
}

export const sortSyncOps = <T>(ops: SyncOp<T>[]): SyncOp<T>[] => {
  return [...ops].sort((a, b) => {
    const order = compareHlc(a.hlc, b.hlc)
    if (order !== 0) return order
    return a.id.localeCompare(b.id)
  })
}

export const dedupeSyncOps = <T>(ops: SyncOp<T>[]): SyncOp<T>[] => {
  const seen = new Set<string>()
  const result: SyncOp<T>[] = []
  for (const op of ops) {
    if (seen.has(op.id)) continue
    seen.add(op.id)
    result.push(op)
  }
  return result
}

export interface EntityState<T> {
  value: T | null
  hlc: Hlc
}

export interface SyncConflict<T> {
  entity: string
  entityId: string
  local: T | null
  remote: T | null
  winnerHlc: Hlc
  loserHlc: Hlc
}

export const entityKey = (entity: string, entityId: string): string => `${entity}\u0000${entityId}`

/**
 * 按 HLC 应用操作；同 key 旧操作被忽略，值不同则记录为可见冲突。
 */
export const applySyncOps = <T>(
  state: Map<string, EntityState<T>>,
  ops: SyncOp<T>[],
  isEqual: (a: T, b: T) => boolean = (a, b) => Object.is(a, b),
): SyncConflict<T>[] => {
  const conflicts: SyncConflict<T>[] = []
  for (const op of sortSyncOps(dedupeSyncOps(ops))) {
    const key = entityKey(op.entity, op.entityId)
    const current = state.get(key)
    if (current && compareHlc(op.hlc, current.hlc) <= 0) continue

    const nextValue = op.kind === 'delete' ? null : (op.payload ?? null)
    if (current && current.value != null && nextValue != null && !isEqual(current.value, nextValue)) {
      conflicts.push({
        entity: op.entity,
        entityId: op.entityId,
        local: current.value,
        remote: nextValue,
        winnerHlc: op.hlc,
        loserHlc: current.hlc,
      })
    }
    state.set(key, { value: nextValue, hlc: op.hlc })
  }
  return conflicts
}
