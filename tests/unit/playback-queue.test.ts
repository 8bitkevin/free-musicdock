import { describe, expect, it } from 'vitest'
import { Queue, type TrackRef } from '../../src/domain/playback/queue'

const makeTracks = (...ids: string[]): TrackRef[] => ids.map(id => ({ id }))

const ids = (tracks: readonly TrackRef[]): string[] => tracks.map(track => track.id)

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('Queue 播放模式', () => {
  it('顺序模式从第一首开始，播到末尾停止', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), mode: 'sequential' })
    expect(queue.current).toBeNull()

    expect(queue.next()?.id).toBe('a')
    expect(queue.next()?.id).toBe('b')
    expect(queue.next()?.id).toBe('c')
    expect(queue.next()).toBeNull()
    expect(queue.current?.id).toBe('c')
  })

  it('列表循环在末尾回到第一首', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 2, mode: 'listLoop' })
    expect(queue.next()?.id).toBe('a')
    expect(queue.next()?.id).toBe('b')
  })

  it('单曲循环始终返回当前曲目', () => {
    const queue = new Queue({ items: makeTracks('a', 'b'), currentIndex: 1, mode: 'singleLoop' })
    expect(queue.next()?.id).toBe('b')
    expect(queue.next()?.id).toBe('b')
    expect(queue.getState().history).toHaveLength(0)
  })

  it('单曲循环没有当前曲目时从第一首开始', () => {
    const queue = new Queue({ items: makeTracks('a', 'b'), mode: 'singleLoop' })
    expect(queue.next()?.id).toBe('a')
    expect(queue.next()?.id).toBe('a')
  })

  it('手动下一首忽略单曲循环', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 0, mode: 'singleLoop' })
    expect(queue.next()?.id).toBe('a')
    expect(queue.next({ ignoreSingleLoop: true })?.id).toBe('b')
    expect(queue.next({ ignoreSingleLoop: true })?.id).toBe('c')
    expect(queue.next({ ignoreSingleLoop: true })?.id).toBe('a')
  })

  it('随机模式使用洗牌顺序，不重复直到一轮结束', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b', 'c', 'd', 'e'), mode: 'random' },
      { random: seededRandom(7) },
    )
    const seen = new Set<string>()
    for (let i = 0; i < 5; i += 1) {
      const track = queue.next()
      expect(track).not.toBeNull()
      seen.add(track?.id ?? '')
    }
    expect(seen.size).toBe(5)
  })

  it('随机模式把当前曲目放在洗牌顺序首位', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b', 'c'), currentIndex: 1, mode: 'random' },
      { random: seededRandom(1) },
    )
    const state = queue.getState()
    expect(state.shuffleOrder[0]).toBe(1)
    expect(state.shuffleCursor).toBe(0)
    expect([...state.shuffleOrder].sort()).toEqual([0, 1, 2])
    expect(queue.next()?.id).not.toBe('b')
  })

  it('随机模式上一首按历史回退且不重新洗牌', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b', 'c', 'd'), mode: 'random' },
      { random: seededRandom(3) },
    )
    const first = queue.next()
    queue.next()
    const orderBefore = queue.getState().shuffleOrder

    expect(queue.previous()?.id).toBe(first?.id)
    expect(queue.getState().shuffleOrder).toEqual(orderBefore)
    expect(queue.current?.id).toBe(first?.id)
  })

  it('随机模式游标在起点时上一首返回 null', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b'), currentIndex: 0, mode: 'random' },
      { random: seededRandom(5) },
    )
    expect(queue.getState().shuffleCursor).toBe(0)
    expect(queue.previous()).toBeNull()
  })

  it('上一首在没有历史时按模式回退', () => {
    const listLoop = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 0 })
    expect(listLoop.previous()?.id).toBe('c')

    const sequential = new Queue({ items: makeTracks('a', 'b'), currentIndex: 0, mode: 'sequential' })
    expect(sequential.previous()).toBeNull()

    const singleLoop = new Queue({ items: makeTracks('a', 'b'), currentIndex: 0, mode: 'singleLoop' })
    expect(singleLoop.previous()?.id).toBe('b')
  })
})

describe('Queue 稍后播放', () => {
  it('稍后播放优先于当前模式，且按入队顺序消费', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 0 })
    queue.enqueuePlayLater({ id: 'x' })
    queue.enqueuePlayLater({ id: 'y' })

    expect(queue.next()?.id).toBe('x')
    expect(queue.next()?.id).toBe('y')
    expect(queue.next()?.id).toBe('b')
  })

  it('稍后播放的曲目已在队列中时切换到其队列位置', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 0 })
    queue.enqueuePlayLater({ id: 'b' })

    expect(queue.next()?.id).toBe('b')
    expect(queue.currentIndex).toBe(1)
    expect(queue.next()?.id).toBe('c')
  })

  it('稍后播放结束后从原位置继续', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 1 })
    queue.enqueuePlayLater({ id: 'x' })

    expect(queue.next()?.id).toBe('x')
    expect(queue.currentIndex).toBe(-1)
    expect(queue.next()?.id).toBe('c')
  })

  it('重复入队被忽略，可移除与清空', () => {
    const queue = new Queue()
    expect(queue.enqueuePlayLater({ id: 'x' })).toBe(true)
    expect(queue.enqueuePlayLater({ id: 'x' })).toBe(false)
    expect(queue.getState().playLater.map(track => track.id)).toEqual(['x'])

    expect(queue.removePlayLater('y')).toBe(false)
    expect(queue.removePlayLater('x')).toBe(true)
    queue.enqueuePlayLater({ id: 'z' })
    queue.clearPlayLater()
    expect(queue.getState().playLater).toHaveLength(0)
  })

  it('回退到稍后播放曲目后仍能恢复队列位置', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 1 })
    queue.enqueuePlayLater({ id: 'x' })

    expect(queue.next()?.id).toBe('x')
    expect(queue.previous()?.id).toBe('b')
    expect(queue.currentIndex).toBe(1)
  })
})

describe('Queue 队列变更', () => {
  it('空队列的所有操作安全返回', () => {
    const queue = new Queue()
    expect(queue.next()).toBeNull()
    expect(queue.previous()).toBeNull()
    expect(queue.jumpTo(0)).toBeNull()
    expect(queue.move(0, 1)).toBe(false)
    queue.removeTracks(['a'])
    expect(queue.items).toHaveLength(0)

    queue.setItems(makeTracks('a'))
    expect(queue.next()?.id).toBe('a')
  })

  it('setItems 按 id 保留当前曲目，移出队列后继续播放', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 1 })

    queue.setItems(makeTracks('b', 'c'))
    expect(queue.current?.id).toBe('b')
    expect(queue.currentIndex).toBe(0)

    queue.setItems(makeTracks('c'))
    expect(queue.current?.id).toBe('b')
    expect(queue.currentIndex).toBe(-1)
    expect(queue.next()?.id).toBe('c')
  })

  it('删除当前曲目后继续播放，下一首从原位置开始', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 1 })
    queue.removeTracks(['b'])

    expect(queue.current?.id).toBe('b')
    expect(queue.currentIndex).toBe(-1)
    expect(ids(queue.items)).toEqual(['a', 'c'])
    expect(queue.next()?.id).toBe('c')
  })

  it('删除当前曲目之前的曲目会修正下标', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 2 })
    queue.removeTracks(['a'])

    expect(ids(queue.items)).toEqual(['b', 'c'])
    expect(queue.current?.id).toBe('c')
    expect(queue.currentIndex).toBe(1)
    expect(queue.next()?.id).toBe('b')
  })

  it('排序后保持当前曲目并更新下标', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c'), currentIndex: 1 })
    expect(queue.move(1, 2)).toBe(true)

    expect(ids(queue.items)).toEqual(['a', 'c', 'b'])
    expect(queue.current?.id).toBe('b')
    expect(queue.currentIndex).toBe(2)
    expect(queue.move(-1, 0)).toBe(false)
    expect(queue.move(3, 0)).toBe(false)
  })

  it('追加曲目与清空队列', () => {
    const queue = new Queue({ items: makeTracks('a') })
    queue.addTracks(makeTracks('b', 'c'))
    expect(ids(queue.items)).toEqual(['a', 'b', 'c'])

    queue.next()
    queue.enqueuePlayLater({ id: 'x' })
    queue.clear()
    expect(queue.items).toHaveLength(0)
    expect(queue.current).toBeNull()
    expect(queue.getState().playLater).toHaveLength(0)
    expect(queue.getState().history).toHaveLength(0)
  })

  it('跳转到指定曲目并记录历史', () => {
    const queue = new Queue({ items: makeTracks('a', 'b', 'c') })
    expect(queue.next()?.id).toBe('a')
    expect(queue.jumpTo(2)?.id).toBe('c')
    expect(queue.getState().history.map(track => track.id)).toEqual(['a'])
    expect(queue.previous()?.id).toBe('a')
    expect(queue.jumpTo(-1)).toBeNull()
    expect(queue.jumpTo(3)).toBeNull()
  })

  it('历史记录遵守上限', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b', 'c', 'd', 'e') },
      { historyLimit: 2 },
    )
    queue.next()
    queue.next()
    queue.next()
    queue.next()
    expect(queue.getState().history.map(track => track.id)).toEqual(['b', 'c'])
  })

  it('随机模式下变更队列后仍是合法排列', () => {
    const queue = new Queue(
      { items: makeTracks('a', 'b'), mode: 'random' },
      { random: seededRandom(11) },
    )
    queue.addTracks(makeTracks('c', 'd'))
    const state = queue.getState()
    expect([...state.shuffleOrder].sort()).toEqual([0, 1, 2, 3])
  })

  it('切换模式时维护洗牌状态', () => {
    const queue = new Queue({ items: makeTracks('a', 'b'), mode: 'sequential' })
    queue.setMode('random')
    expect(queue.getState().shuffleOrder).toHaveLength(2)
    queue.setMode('listLoop')
    expect(queue.getState().shuffleOrder).toHaveLength(0)
    expect(queue.getState().shuffleCursor).toBe(-1)
  })
})

describe('Queue 事件', () => {
  it('订阅者收到变更事件，取消订阅后不再收到', () => {
    const queue = new Queue({ items: makeTracks('a') })
    const events: string[] = []
    const unsubscribe = queue.subscribe(event => events.push(event.type))

    queue.setMode('sequential')
    queue.enqueuePlayLater({ id: 'x' })
    queue.setItems(makeTracks('a', 'b'))
    unsubscribe()
    queue.next()

    expect(events).toEqual(['mode', 'playLater', 'items'])
  })

  it('事件快照包含最新状态且不暴露内部数组', () => {
    const queue = new Queue({ items: makeTracks('a', 'b') })
    let snapshot = queue.getState()
    queue.subscribe(event => {
      snapshot = event.state
    })
    queue.next()

    expect(ids(snapshot.items)).toEqual(['a', 'b'])
    expect(snapshot.currentIndex).toBe(0)

    const mutable = queue.getState()
    mutable.items.push({ id: 'x' })
    expect(queue.items).toHaveLength(2)
  })
})
