// LWW（Last-Write-Wins）合并与冲突可见性。
// 纯 Domain 实现：比较规则由调用方注入，不绑定具体实体。

import { compareHlc, type Hlc } from './hlc'

export interface LwwValue<T> {
  value: T
  hlc: Hlc
}

export type LwwWinner = 'local' | 'remote' | 'equal'

export interface LwwMergeResult<T> {
  value: LwwValue<T>
  winner: LwwWinner
  /** 两个值不同即视为可见冲突，便于同步日志与诊断页展示。 */
  conflict: boolean
  loser: LwwValue<T> | null
}

export const mergeLww = <T>(
  local: LwwValue<T>,
  remote: LwwValue<T>,
  isEqual: (a: T, b: T) => boolean = (a, b) => Object.is(a, b),
): LwwMergeResult<T> => {
  const order = compareHlc(local.hlc, remote.hlc)
  const conflict = !isEqual(local.value, remote.value)

  if (order === 0) {
    return { value: local, winner: 'equal', conflict, loser: conflict ? remote : null }
  }
  if (order > 0) {
    return { value: local, winner: 'local', conflict, loser: conflict ? remote : null }
  }
  return { value: remote, winner: 'remote', conflict, loser: conflict ? local : null }
}

export interface LwwMapConflict<T> {
  key: string
  local: LwwValue<T>
  remote: LwwValue<T>
  result: LwwValue<T>
}

export interface LwwMapSnapshot<T> {
  key: string
  value: LwwValue<T>
}

/**
 * 以 key 为单位的 LWW 映射，便于同步列表/设置等实体集合。
 */
export class LwwMap<T> {
  private readonly entries = new Map<string, LwwValue<T>>()

  constructor(private readonly isEqual: (a: T, b: T) => boolean = (a, b) => Object.is(a, b)) {}

  get(key: string): LwwValue<T> | undefined {
    return this.entries.get(key)
  }

  set(key: string, value: LwwValue<T>): LwwMergeResult<T> | null {
    const local = this.entries.get(key)
    if (!local) {
      this.entries.set(key, value)
      return null
    }
    const merged = mergeLww(local, value, this.isEqual)
    this.entries.set(key, merged.value)
    return merged
  }

  merge(remote: LwwMapSnapshot<T>[]): LwwMapConflict<T>[] {
    const conflicts: LwwMapConflict<T>[] = []
    for (const entry of remote) {
      const local = this.entries.get(entry.key)
      if (!local) {
        this.entries.set(entry.key, entry.value)
        continue
      }
      const merged = mergeLww(local, entry.value, this.isEqual)
      this.entries.set(entry.key, merged.value)
      if (merged.conflict) {
        conflicts.push({
          key: entry.key,
          local,
          remote: entry.value,
          result: merged.value,
        })
      }
    }
    return conflicts
  }

  snapshot(): LwwMapSnapshot<T>[] {
    return Array.from(this.entries.entries()).map(([key, value]) => ({ key, value }))
  }

  keys(): string[] {
    return Array.from(this.entries.keys())
  }
}
