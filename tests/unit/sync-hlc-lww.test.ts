import { describe, expect, it } from 'vitest'
import { HybridLogicalClock, compareHlc, decodeHlc, encodeHlc, type Hlc } from '@domain/sync/hlc'
import { LwwMap, mergeLww } from '@domain/sync/lww'
import { applySyncOps, dedupeSyncOps, sortSyncOps, type SyncOp } from '@domain/sync/oplog'

const hlc = (wall: number, counter: number, node = 'a'): Hlc => ({ wall, counter, node })

describe('HybridLogicalClock', () => {
  it('同一毫秒内严格递增', () => {
    let now = 1000
    const clock = new HybridLogicalClock('n1', () => now)
    expect(clock.now()).toEqual(hlc(1000, 0, 'n1'))
    expect(clock.now()).toEqual(hlc(1000, 1, 'n1'))
    now = 1001
    expect(clock.now()).toEqual(hlc(1001, 0, 'n1'))
  })

  it('接收远端后本地时间戳大于双方', () => {
    let now = 1000
    const clock = new HybridLogicalClock('n1', () => now)
    clock.now()
    const received = clock.receive(hlc(2000, 5, 'n2'))
    expect(received.wall).toBe(2000)
    expect(received.counter).toBe(6)
    expect(compareHlc(clock.now(), received)).toBeGreaterThan(0)
  })

  it('编解码与比较可往返', () => {
    const value = hlc(1700000000000, 42, 'node-x')
    expect(decodeHlc(encodeHlc(value))).toEqual(value)
    expect(decodeHlc('bad')).toBe(null)
    expect(compareHlc(hlc(1, 0), hlc(1, 1))).toBeLessThan(0)
    expect(compareHlc(hlc(1, 0, 'a'), hlc(1, 0, 'b'))).toBeLessThan(0)
  })
})

describe('LWW merge', () => {
  it('较新 HLC 胜出并保留冲突信息', () => {
    const local = { value: 'old', hlc: hlc(1, 0) }
    const remote = { value: 'new', hlc: hlc(2, 0) }
    const result = mergeLww(local, remote)
    expect(result.value).toBe(remote)
    expect(result.winner).toBe('remote')
    expect(result.conflict).toBe(true)
    expect(result.loser).toBe(local)
  })

  it('相同值不产生冲突', () => {
    const result = mergeLww({ value: 'same', hlc: hlc(1, 0) }, { value: 'same', hlc: hlc(2, 0) })
    expect(result.conflict).toBe(false)
    expect(result.winner).toBe('remote')
  })

  it('LwwMap 合并可汇报每个 key 的冲突', () => {
    const map = new LwwMap<string>()
    map.set('k1', { value: 'a', hlc: hlc(1, 0) })
    const conflicts = map.merge([
      { key: 'k1', value: { value: 'b', hlc: hlc(2, 0) } },
      { key: 'k2', value: { value: 'c', hlc: hlc(1, 0) } },
    ])
    expect(map.get('k1')?.value).toBe('b')
    expect(map.get('k2')?.value).toBe('c')
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.key).toBe('k1')
  })
})

describe('oplog', () => {
  it('排序、去重并按 HLC 应用', () => {
    const ops: SyncOp<string>[] = [
      { id: 'b', entity: 'list', entityId: '1', kind: 'set', hlc: hlc(2, 0), payload: 'new' },
      { id: 'a', entity: 'list', entityId: '1', kind: 'set', hlc: hlc(1, 0), payload: 'old' },
      { id: 'a', entity: 'list', entityId: '1', kind: 'set', hlc: hlc(1, 0), payload: 'old' },
    ]
    expect(sortSyncOps(dedupeSyncOps(ops)).map(op => op.id)).toEqual(['a', 'b'])

    const state = new Map<string, { value: string | null, hlc: Hlc }>()
    const conflicts = applySyncOps(state, ops)
    expect(state.get('list\u00001')?.value).toBe('new')
    expect(conflicts).toHaveLength(1)
  })

  it('删除操作以 tombstone 生效', () => {
    const state = new Map<string, { value: string | null, hlc: Hlc }>()
    applySyncOps(state, [
      { id: '1', entity: 'list', entityId: '1', kind: 'set', hlc: hlc(1, 0), payload: 'x' },
      { id: '2', entity: 'list', entityId: '1', kind: 'delete', hlc: hlc(2, 0) },
    ])
    expect(state.get('list\u00001')?.value).toBe(null)
  })
})
