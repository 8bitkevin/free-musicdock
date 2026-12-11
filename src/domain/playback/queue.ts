/**
 * 播放队列领域模型。
 *
 * 纯 TypeScript：不依赖 Vue、Electron、DOM 或 Node API。
 * “下一首是谁”只在本文件的 `next()` 中实现，UI 通过事件订阅变更。
 */

export type QueueMode = 'listLoop' | 'singleLoop' | 'random' | 'sequential'

export interface TrackRef {
  id: string
}

export interface QueueState<T extends TrackRef = TrackRef> {
  items: T[]
  currentIndex: number
  mode: QueueMode
  shuffleOrder: number[]
  shuffleCursor: number
  playLater: T[]
  history: T[]
}

export type QueueEventType = 'items' | 'current' | 'mode' | 'shuffle' | 'playLater' | 'history'

export interface QueueEvent<T extends TrackRef = TrackRef> {
  type: QueueEventType
  state: QueueState<T>
}

export interface QueueOptions {
  /** 随机源，测试可注入确定性实现；默认 `Math.random`。 */
  random?: () => number
  /** 历史记录上限，默认 100。 */
  historyLimit?: number
}

export interface QueueInit<T extends TrackRef> {
  items?: readonly T[]
  mode?: QueueMode
  /** 初始当前曲目下标，-1 表示尚未开始播放。 */
  currentIndex?: number
}

export interface NextOptions {
  /** 手动下一首时忽略单曲循环，按列表循环前进。 */
  ignoreSingleLoop?: boolean
}

interface HistoryEntry<T extends TrackRef> {
  track: T
  index: number
}

const DEFAULT_HISTORY_LIMIT = 100

export class Queue<T extends TrackRef = TrackRef> {
  private tracks: T[] = []
  /** 当前曲目在 items 中的下标；外部曲目（稍后播放）为 -1。 */
  private index = -1
  /** 不在 items 中的当前曲目（稍后播放或已被移出队列）。 */
  private external: T | null = null
  /** 当前曲目为外部曲目时，继续播放的基准下标。 */
  private anchor = -1
  private modeValue: QueueMode = 'listLoop'
  private shuffleOrder: number[] = []
  private shuffleCursor = -1
  private playLater: T[] = []
  private history: HistoryEntry<T>[] = []
  private readonly listeners = new Set<(event: QueueEvent<T>) => void>()
  private readonly random: () => number
  private readonly historyLimit: number

  constructor(init: QueueInit<T> = {}, options: QueueOptions = {}) {
    this.random = options.random ?? Math.random
    this.historyLimit = Math.max(1, options.historyLimit ?? DEFAULT_HISTORY_LIMIT)
    this.modeValue = init.mode ?? 'listLoop'
    this.tracks = [...(init.items ?? [])]
    const requested = init.currentIndex ?? -1
    if (requested >= 0 && requested < this.tracks.length) {
      this.index = requested
      this.anchor = requested
    }
    this.rebuildShuffle()
  }

  get mode(): QueueMode {
    return this.modeValue
  }

  get items(): readonly T[] {
    return this.tracks
  }

  get current(): T | null {
    if (this.external) return this.external
    return this.index >= 0 ? this.tracks[this.index] ?? null : null
  }

  get currentIndex(): number {
    return this.index
  }

  getState(): QueueState<T> {
    return {
      items: [...this.tracks],
      currentIndex: this.index,
      mode: this.modeValue,
      shuffleOrder: [...this.shuffleOrder],
      shuffleCursor: this.shuffleCursor,
      playLater: [...this.playLater],
      history: this.history.map(entry => entry.track),
    }
  }

  subscribe(listener: (event: QueueEvent<T>) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setMode(mode: QueueMode): void {
    if (this.modeValue === mode) return
    this.modeValue = mode
    if (mode === 'random') this.rebuildShuffle()
    else {
      this.shuffleOrder = []
      this.shuffleCursor = -1
    }
    this.emit('mode')
  }

  /** 重新洗牌（仅随机模式生效），保留当前曲目在顺序首位。 */
  reshuffle(): void {
    if (this.modeValue !== 'random') return
    this.rebuildShuffle()
    this.emit('shuffle')
  }

  setItems(items: readonly T[]): void {
    const current = this.current
    this.tracks = [...items]
    this.adoptCurrent(current)
    this.rebuildShuffle()
    this.emit('items')
  }

  addTracks(tracks: readonly T[]): void {
    if (!tracks.length) return
    this.tracks.push(...tracks)
    this.rebuildShuffle()
    this.emit('items')
  }

  removeTracks(ids: readonly string[]): void {
    if (!ids.length) return
    const removing = new Set(ids)
    const current = this.current
    const previousIndex = this.index
    const before = this.tracks.length
    this.tracks = this.tracks.filter(track => !removing.has(track.id))
    if (this.tracks.length === before) return

    if (current) {
      const idx = this.tracks.findIndex(track => track.id === current.id)
      if (idx >= 0) {
        this.index = idx
        this.external = null
        this.anchor = idx
      } else {
        // 当前曲目被移出队列：继续播放，下一首从原位置的下一个开始
        this.index = -1
        this.external = current
        this.anchor = previousIndex >= 0 ? Math.max(-1, previousIndex - 1) : -1
      }
    } else {
      this.index = -1
      this.external = null
      this.anchor = -1
    }

    this.rebuildShuffle()
    this.emit('items')
    this.emit('current')
  }

  move(from: number, to: number): boolean {
    if (from === to) return false
    if (from < 0 || from >= this.tracks.length) return false
    if (to < 0 || to >= this.tracks.length) return false
    const current = this.current
    const [moved] = this.tracks.splice(from, 1)
    if (!moved) return false
    this.tracks.splice(to, 0, moved)
    this.adoptCurrent(current)
    this.rebuildShuffle()
    this.emit('items')
    return true
  }

  clear(): void {
    this.tracks = []
    this.index = -1
    this.external = null
    this.anchor = -1
    this.shuffleOrder = []
    this.shuffleCursor = -1
    this.playLater = []
    this.history = []
    this.emit('items')
    this.emit('current')
    this.emit('playLater')
  }

  enqueuePlayLater(track: T): boolean {
    if (this.playLater.some(item => item.id === track.id)) return false
    this.playLater.push(track)
    this.emit('playLater')
    return true
  }

  removePlayLater(id: string): boolean {
    const index = this.playLater.findIndex(track => track.id === id)
    if (index < 0) return false
    this.playLater.splice(index, 1)
    this.emit('playLater')
    return true
  }

  clearPlayLater(): void {
    if (!this.playLater.length) return
    this.playLater = []
    this.emit('playLater')
  }

  jumpTo(index: number): T | null {
    if (index < 0 || index >= this.tracks.length) return null
    const previous = this.current
    const previousIndex = this.index
    this.index = index
    this.external = null
    this.anchor = index
    this.syncShuffleCursor(index)
    if (previous && previous.id !== this.tracks[index]?.id) {
      this.pushHistory(previous, previousIndex)
      this.emit('current')
      this.emit('history')
    } else {
      this.emit('current')
    }
    return this.tracks[index] ?? null
  }

  /**
   * 前进到下一首并返回它；没有下一首时返回 null（不改变当前曲目）。
   * 稍后播放优先于任何循环模式；`ignoreSingleLoop` 用于手动下一首。
   */
  next(options: NextOptions = {}): T | null {
    if (this.playLater.length) return this.consumePlayLater()
    if (!this.tracks.length) return null

    switch (this.modeValue) {
      case 'singleLoop': {
        const current = this.current
        if (!options.ignoreSingleLoop || this.tracks.length <= 1) return current ?? this.transitionTo(0)
        const base = this.baseIndex()
        const nextIndex = base < 0 ? 0 : (base + 1) % this.tracks.length
        return this.transitionTo(nextIndex)
      }
      case 'sequential': {
        const nextIndex = this.baseIndex() + 1
        return nextIndex < this.tracks.length ? this.transitionTo(nextIndex) : null
      }
      case 'listLoop': {
        const base = this.baseIndex()
        const nextIndex = base < 0 ? 0 : (base + 1) % this.tracks.length
        return this.transitionTo(nextIndex)
      }
      case 'random':
        return this.nextRandom()
    }
  }

  /**
   * 回到上一首并返回它。
   * 随机模式按历史回退，不重新洗牌；历史为空时按当前洗牌游标回退。
   */
  previous(): T | null {
    const entry = this.history.pop()
    if (entry) {
      this.emit('history')
      return this.restore(entry)
    }
    if (!this.current) return null

    switch (this.modeValue) {
      case 'singleLoop':
      case 'listLoop': {
        const base = this.baseIndex()
        if (base < 0) return null
        const previousIndex = base === 0 ? this.tracks.length - 1 : base - 1
        return this.transitionTo(previousIndex, false)
      }
      case 'sequential': {
        const base = this.baseIndex()
        return base > 0 ? this.transitionTo(base - 1, false) : null
      }
      case 'random': {
        if (this.shuffleCursor <= 0) return null
        const cursor = this.shuffleCursor - 1
        const nextIndex = this.shuffleOrder[cursor]
        if (nextIndex === undefined) return null
        this.shuffleCursor = cursor
        return this.transitionTo(nextIndex, false)
      }
    }
  }

  private consumePlayLater(): T | null {
    const track = this.playLater.shift()
    if (!track) return null
    const previous = this.current
    const previousIndex = this.index
    const idx = this.tracks.findIndex(item => item.id === track.id)
    if (idx >= 0) {
      this.index = idx
      this.external = null
      this.anchor = idx
      this.syncShuffleCursor(idx)
    } else {
      this.index = -1
      this.external = track
      // anchor 保持原位，稍后播放结束后从原位继续
    }
    if (previous && previous.id !== track.id) {
      this.pushHistory(previous, previousIndex)
      this.emit('history')
    }
    this.emit('playLater')
    this.emit('current')
    return track
  }

  private nextRandom(): T | null {
    if (this.shuffleOrder.length !== this.tracks.length) this.rebuildShuffle()

    let cursor: number
    if (this.shuffleCursor < 0) {
      cursor = 0
    } else if (this.shuffleCursor + 1 >= this.shuffleOrder.length) {
      const hadCurrentInQueue = this.index >= 0
      this.rebuildShuffle()
      cursor = hadCurrentInQueue && this.shuffleOrder.length > 1 ? 1 : 0
    } else {
      cursor = this.shuffleCursor + 1
    }

    const nextIndex = this.shuffleOrder[cursor]
    if (nextIndex === undefined) return null
    this.shuffleCursor = cursor
    return this.transitionTo(nextIndex)
  }

  /** 当前曲目在 items 中的基准下标；外部曲目回退到 anchor。 */
  private baseIndex(): number {
    return this.index >= 0 ? this.index : this.anchor
  }

  private transitionTo(index: number, recordHistory = true): T | null {
    const track = this.tracks[index]
    if (!track) return null
    const previous = this.current
    const previousIndex = this.index
    this.index = index
    this.external = null
    this.anchor = index
    this.syncShuffleCursor(index)
    if (previous && previous.id !== track.id) {
      if (recordHistory) this.pushHistory(previous, previousIndex)
      this.emit('current')
      this.emit('history')
    } else {
      this.emit('current')
    }
    return track
  }

  private restore(entry: HistoryEntry<T>): T | null {
    const idx = this.tracks.findIndex(track => track.id === entry.track.id)
    if (idx >= 0) {
      this.index = idx
      this.external = null
      this.anchor = idx
      this.syncShuffleCursor(idx)
      this.emit('current')
      return this.tracks[idx] ?? null
    }
    this.index = -1
    this.external = entry.track
    this.anchor = entry.index
    this.emit('current')
    return entry.track
  }

  private adoptCurrent(current: T | null): void {
    if (!current) {
      this.index = -1
      this.external = null
      this.anchor = -1
      return
    }
    const idx = this.tracks.findIndex(track => track.id === current.id)
    if (idx >= 0) {
      this.index = idx
      this.external = null
      this.anchor = idx
    } else {
      this.index = -1
      this.external = current
      this.anchor = -1
    }
  }

  private syncShuffleCursor(index: number): void {
    if (this.modeValue !== 'random') return
    this.shuffleCursor = this.shuffleOrder.indexOf(index)
  }

  private pushHistory(track: T, index: number): void {
    const last = this.history[this.history.length - 1]
    if (last && last.track.id === track.id) return
    this.history.push({ track, index })
    if (this.history.length > this.historyLimit) {
      this.history.splice(0, this.history.length - this.historyLimit)
    }
  }

  private rebuildShuffle(): void {
    this.shuffleOrder = []
    this.shuffleCursor = -1
    if (this.modeValue !== 'random' || !this.tracks.length) return

    const order = this.tracks.map((_, index) => index)
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.clampRandom() * (i + 1))
      const a = order[i]
      const b = order[j]
      if (a === undefined || b === undefined) continue
      order[i] = b
      order[j] = a
    }

    let currentIndex = this.index
    if (currentIndex < 0 && this.external) {
      const externalId = this.external.id
      currentIndex = this.tracks.findIndex(track => track.id === externalId)
    }
    if (currentIndex >= 0) {
      const position = order.indexOf(currentIndex)
      if (position > 0) {
        order.splice(position, 1)
        order.unshift(currentIndex)
      }
      this.shuffleCursor = 0
    }
    this.shuffleOrder = order
  }

  private clampRandom(): number {
    const value = this.random()
    if (!Number.isFinite(value) || value <= 0) return 0
    if (value >= 1) return 0.999999999
    return value
  }

  private emit(type: QueueEventType): void {
    if (!this.listeners.size) return
    const event: QueueEvent<T> = { type, state: this.getState() }
    for (const listener of this.listeners) listener(event)
  }
}
