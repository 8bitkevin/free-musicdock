import { describe, expect, it } from 'vitest'
import { SyncEngine } from '@domain/sync/engine'

describe('SyncEngine', () => {
  it('两端并发写入按 HLC/LWW 收敛并暴露冲突', () => {
    let now = 1000
    const a = new SyncEngine<string>({ nodeId: 'a', now: () => now })
    const b = new SyncEngine<string>({ nodeId: 'b', now: () => now })

    a.set('list', '1', 'from-a')
    b.set('list', '1', 'from-b')

    const aOps = a.exportPending()
    const bOps = b.exportPending()
    const conflictsAtA = a.receive(bOps)
    const conflictsAtB = b.receive(aOps)

    expect(a.get('list', '1')?.value).toBe('from-b')
    expect(b.get('list', '1')?.value).toBe('from-b')
    // 落败端在应用远端新值时会记录冲突；胜出端只会忽略旧操作。
    expect(conflictsAtA).toHaveLength(1)
    expect(conflictsAtB).toHaveLength(0)
  })

  it('离线写入累积，确认后清空', () => {
    let now = 1000
    const engine = new SyncEngine<number>({ nodeId: 'n1', now: () => now })
    engine.set('setting', 'volume', 50)
    now = 1001
    engine.set('setting', 'volume', 60)

    expect(engine.pendingCount()).toBe(2)
    const pending = engine.exportPending()
    engine.acknowledge([pending[0]!.id])
    expect(engine.pendingCount()).toBe(1)
    engine.acknowledge([pending[1]!.id])
    expect(engine.pendingCount()).toBe(0)
    expect(engine.get('setting', 'volume')?.value).toBe(60)
  })

  it('接收远端后本地时间戳继续递增', () => {
    let now = 1000
    const local = new SyncEngine<string>({ nodeId: 'a', now: () => now })
    const remote = new SyncEngine<string>({ nodeId: 'b', now: () => now })
    remote.set('list', '1', 'remote')

    local.receive(remote.exportPending())
    const localOp = local.set('list', '1', 'local-after-receive')
    expect(localOp.hlc.wall).toBe(1000)
    expect(local.get('list', '1')?.value).toBe('local-after-receive')
  })

  it('删除以 tombstone 同步', () => {
    const engine = new SyncEngine<string>({ nodeId: 'n1', now: () => 1000 })
    engine.set('list', '1', 'x')
    engine.delete('list', '1')
    expect(engine.get('list', '1')?.value).toBe(null)
    expect(engine.snapshot()[0]?.value).toBe(null)
  })
})
