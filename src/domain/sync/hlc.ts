// Hybrid Logical Clock：为同步协议提供全序时间戳。
// 纯 Domain 实现：时间源与节点 id 由调用方注入，不依赖 Node/Electron。

export interface Hlc {
  /** 物理时间（毫秒）。 */
  wall: number
  /** 同一毫秒内的逻辑计数。 */
  counter: number
  /** 节点 id，用于同时间戳下的确定性排序。 */
  node: string
}

const encodePart = (value: number): string => value.toString(36)

export const compareHlc = (a: Hlc, b: Hlc): number => {
  if (a.wall !== b.wall) return a.wall < b.wall ? -1 : 1
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1
  if (a.node === b.node) return 0
  return a.node < b.node ? -1 : 1
}

export const encodeHlc = (hlc: Hlc): string => {
  return `${encodePart(hlc.wall)}:${encodePart(hlc.counter)}:${hlc.node}`
}

export const decodeHlc = (text: string): Hlc | null => {
  const parts = text.split(':')
  if (parts.length !== 3) return null
  const wall = Number.parseInt(parts[0] ?? '', 36)
  const counter = Number.parseInt(parts[1] ?? '', 36)
  const node = parts[2] ?? ''
  if (!Number.isFinite(wall) || !Number.isFinite(counter) || counter < 0 || !node) return null
  return { wall, counter, node }
}

export type NowProvider = () => number

export class HybridLogicalClock {
  private lastWall = 0
  private lastCounter = 0

  constructor(
    private readonly nodeId: string,
    private readonly nowProvider: NowProvider = () => Date.now(),
    initial?: Hlc,
  ) {
    if (!nodeId) throw new Error('HLC nodeId is required')
    if (initial) {
      this.lastWall = initial.wall
      this.lastCounter = initial.counter
    }
  }

  get node(): string {
    return this.nodeId
  }

  /** 生成严格递增的本地时间戳。 */
  now(): Hlc {
    const physical = this.nowProvider()
    if (physical > this.lastWall) {
      this.lastWall = physical
      this.lastCounter = 0
    } else {
      this.lastCounter += 1
    }
    return { wall: this.lastWall, counter: this.lastCounter, node: this.nodeId }
  }

  /** 合并远端时间戳，保证后续本地时间戳一定大于双方。 */
  receive(remote: Hlc): Hlc {
    const physical = this.nowProvider()
    const maxWall = Math.max(physical, this.lastWall, remote.wall)
    if (maxWall === this.lastWall && maxWall === remote.wall) {
      this.lastCounter = Math.max(this.lastCounter, remote.counter) + 1
    } else if (maxWall === this.lastWall) {
      this.lastCounter += 1
    } else if (maxWall === remote.wall) {
      this.lastCounter = remote.counter + 1
    } else {
      this.lastCounter = 0
    }
    this.lastWall = maxWall
    return { wall: this.lastWall, counter: this.lastCounter, node: this.nodeId }
  }

  peek(): Hlc {
    return { wall: this.lastWall, counter: this.lastCounter, node: this.nodeId }
  }
}
