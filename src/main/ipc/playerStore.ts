/**
 * 主进程播放快照缓存。
 *
 * 只保留最近一份快照，不做历史堆积；渲染层推送 patch，Main 合并后供托盘/歌词/OpenAPI 读取。
 */

import { createPlayerSnapshot, type PlayerSnapshot, type PlayerSnapshotPatch } from '@shared/contracts/player'

export class PlayerSnapshotStore {
  private snapshot: PlayerSnapshot
  private readonly listeners = new Set<(snapshot: PlayerSnapshot) => void>()

  constructor(initial: Partial<PlayerSnapshot> = {}) {
    this.snapshot = createPlayerSnapshot(initial)
  }

  get(): PlayerSnapshot {
    return { ...this.snapshot }
  }

  update(patch: PlayerSnapshotPatch, now = Date.now()): PlayerSnapshot {
    const clean: PlayerSnapshotPatch = {}
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      ;(clean as Record<string, unknown>)[key] = value
    }
    this.snapshot = { ...this.snapshot, ...clean, updatedAt: now }
    const snapshot = this.get()
    for (const listener of this.listeners) listener(snapshot)
    return snapshot
  }

  subscribe(listener: (snapshot: PlayerSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  reset(now = Date.now()): PlayerSnapshot {
    this.snapshot = createPlayerSnapshot({ updatedAt: now })
    const snapshot = this.get()
    for (const listener of this.listeners) listener(snapshot)
    return snapshot
  }
}
