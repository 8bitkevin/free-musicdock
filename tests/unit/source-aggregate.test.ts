import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/domain/error'
import { SourceAggregator, type SourceHealthReporter } from '../../src/domain/sources/aggregate'
import type { Capability, MusicProvider, Quality, SearchQuery, StreamResult, TrackCandidate, TrackRef } from '../../src/domain/sources/provider'
import { SourceRegistry } from '../../src/domain/sources/registry'
import type { Timer, TimerHandle } from '../../src/domain/timer'

const flush = async(): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

const candidate = (id: string, overrides: Partial<TrackCandidate> = {}): TrackCandidate => ({
  id,
  source: 'p1',
  name: id,
  singer: 'singer',
  ...overrides,
})

class StubProvider implements MusicProvider {
  readonly name: string
  readonly capabilities: ReadonlySet<Capability>
  lastSignal: AbortSignal | null = null
  calls = 0

  constructor(
    readonly id: string,
    private readonly behavior: () => Promise<TrackCandidate[]>,
    capabilities: Capability[] = ['search'],
  ) {
    this.name = id
    this.capabilities = new Set(capabilities)
  }

  async search(_query: SearchQuery, signal: AbortSignal): Promise<TrackCandidate[]> {
    this.calls += 1
    this.lastSignal = signal
    return await this.behavior()
  }

  async resolveStream(_track: TrackRef, _quality: Quality, _signal: AbortSignal): Promise<StreamResult> {
    throw new Error('not used')
  }
}

class ManualTimer implements Timer {
  private tasks: Array<{ callback: () => void; cancelled: boolean; delayMs: number }> = []

  setTimeout(callback: () => void, delayMs: number): TimerHandle {
    const task = { callback, cancelled: false, delayMs }
    this.tasks.push(task)
    return {
      cancel: () => {
        task.cancelled = true
      },
    }
  }

  runDelay(delayMs: number): void {
    const due = this.tasks.filter(task => !task.cancelled && task.delayMs === delayMs)
    this.tasks = this.tasks.filter(task => task.cancelled || task.delayMs !== delayMs)
    for (const task of due) task.callback()
  }

  get pending(): number {
    return this.tasks.filter(task => !task.cancelled).length
  }
}

class FakeHealth implements SourceHealthReporter {
  readonly available = new Map<string, boolean>()
  readonly successes: Array<{ id: string; latencyMs: number }> = []
  readonly failures: Array<{ id: string; error: AppError; latencyMs: number }> = []

  isAvailable(providerId: string): boolean {
    return this.available.get(providerId) ?? true
  }

  recordSuccess(providerId: string, latencyMs: number): void {
    this.successes.push({ id: providerId, latencyMs })
  }

  recordFailure(providerId: string, error: AppError, latencyMs: number): void {
    this.failures.push({ id: providerId, error, latencyMs })
  }
}

const createAggregator = (
  providers: Array<{ provider: MusicProvider; priority?: number; enabled?: boolean }>,
  options: { timer?: ManualTimer; concurrency?: number; health?: SourceHealthReporter; now?: () => number } = {},
) => {
  const registry = new SourceRegistry()
  for (const item of providers) {
    registry.register(item.provider, { priority: item.priority, enabled: item.enabled })
  }
  return new SourceAggregator({
    registry,
    timer: options.timer,
    concurrency: options.concurrency,
    health: options.health,
    now: options.now,
  })
}

const signal = (): AbortSignal => new AbortController().signal

describe('SourceAggregator fan-out', () => {
  it('只请求启用且具备 search 能力的源，并按优先级拼接结果', async() => {
    const high = new StubProvider('high', async() => [candidate('high-1')])
    const low = new StubProvider('low', async() => [candidate('low-1')])
    const disabled = new StubProvider('disabled', async() => [candidate('disabled-1')])
    const noSearch = new StubProvider('no-search', async() => [], ['stream'])
    const aggregator = createAggregator([
      { provider: high, priority: 10 },
      { provider: low },
      { provider: disabled, enabled: false },
      { provider: noSearch },
    ])

    const result = await aggregator.search({ keyword: 'x' }, signal())

    expect(result.providerCount).toBe(2)
    expect(result.tracks.map(track => track.id)).toEqual(['high-1', 'low-1'])
    expect(result.failures).toEqual([])
    expect(result.timedOut).toEqual([])
    expect(disabled.calls).toBe(0)
    expect(noSearch.calls).toBe(0)
  })

  it('单源失败返回部分结果并记录错误', async() => {
    const failing = new StubProvider('failing', async() => {
      throw new AppError({ code: 'NETWORK', message: 'boom' })
    })
    const success = new StubProvider('success', async() => [candidate('ok')])
    const aggregator = createAggregator([{ provider: failing, priority: 10 }, { provider: success }])

    const result = await aggregator.search({ keyword: 'x' }, signal())

    expect(result.tracks.map(track => track.id)).toEqual(['ok'])
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toMatchObject({ providerId: 'failing', error: { code: 'NETWORK' } })
  })

  it('空注册表直接返回空结果', async() => {
    const aggregator = createAggregator([])
    await expect(aggregator.search({ keyword: 'x' }, signal())).resolves.toEqual({
      tracks: [],
      failures: [],
      timedOut: [],
      providerCount: 0,
    })
  })

  it('结果应用归一化', async() => {
    const provider = new StubProvider('kw', async() => [candidate('1', {
      name: 'ＡＢＣ (Live)',
      singer: 'B & A',
      interval: '03:55',
      durationMs: undefined,
    })])
    const aggregator = createAggregator([{ provider }])

    const result = await aggregator.search({ keyword: 'x' }, signal())

    expect(result.tracks[0]).toMatchObject({
      name: 'ABC (Live)',
      singer: 'A、B',
      durationMs: 235_000,
    })
  })

  it('熔断源被跳过，成功与失败写入健康记录', async() => {
    const health = new FakeHealth()
    health.available.set('blocked', false)
    const blocked = new StubProvider('blocked', async() => [candidate('blocked')])
    const ok = new StubProvider('ok', async() => [candidate('ok')])
    const failing = new StubProvider('failing', async() => {
      throw new AppError({ code: 'TIMEOUT', message: 'timeout' })
    })
    const aggregator = createAggregator(
      [{ provider: blocked, priority: 10 }, { provider: ok }, { provider: failing }],
      { health, now: () => 100 },
    )

    const result = await aggregator.search({ keyword: 'x' }, signal())

    expect(blocked.calls).toBe(0)
    expect(result.providerCount).toBe(2)
    expect(result.tracks.map(track => track.id)).toEqual(['ok'])
    expect(health.successes).toEqual([{ id: 'ok', latencyMs: 0 }])
    expect(health.failures[0]).toMatchObject({ id: 'failing', error: { code: 'TIMEOUT' }, latencyMs: 0 })
  })
})

describe('SourceAggregator 超时与预算', () => {
  it('单源超时记 TIMEOUT，其它源结果仍返回', async() => {
    const timer = new ManualTimer()
    const slow = new StubProvider('slow', () => new Promise<TrackCandidate[]>(() => {}))
    const fast = new StubProvider('fast', async() => [candidate('fast')])
    const aggregator = createAggregator([{ provider: slow, priority: 10 }, { provider: fast }], { timer })

    const searching = aggregator.search({ keyword: 'x' }, signal())
    await flush()
    timer.runDelay(3000)
    const result = await searching

    expect(result.tracks.map(track => track.id)).toEqual(['fast'])
    expect(result.failures[0]).toMatchObject({ providerId: 'slow', error: { code: 'TIMEOUT' } })
    expect(result.timedOut).toEqual([])
  })

  it('总预算耗尽返回已收集结果与 timedOut', async() => {
    const timer = new ManualTimer()
    const slowA = new StubProvider('slow-a', () => new Promise<TrackCandidate[]>(() => {}))
    const slowB = new StubProvider('slow-b', () => new Promise<TrackCandidate[]>(() => {}))
    const aggregator = createAggregator([{ provider: slowA }, { provider: slowB }], { timer })

    const searching = aggregator.search({ keyword: 'x' }, signal())
    await flush()
    timer.runDelay(5000)
    const result = await searching

    expect(result.tracks).toEqual([])
    expect(result.timedOut).toEqual(['slow-a', 'slow-b'])
    expect(result.providerCount).toBe(2)
    expect(slowA.lastSignal?.aborted).toBe(true)
    expect(slowB.lastSignal?.aborted).toBe(true)
  })

  it('调用方取消立即抛 CANCELLED 并中止子请求', async() => {
    const timer = new ManualTimer()
    const controller = new AbortController()
    const provider = new StubProvider('slow', () => new Promise<TrackCandidate[]>(() => {}))
    const aggregator = createAggregator([{ provider }], { timer })

    const searching = aggregator.search({ keyword: 'x' }, controller.signal)
    await flush()
    controller.abort()

    await expect(searching).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(provider.lastSignal?.aborted).toBe(true)
    expect(timer.pending).toBe(0)
  })

  it('全部完成后清理预算与单源计时器', async() => {
    const timer = new ManualTimer()
    const first = new StubProvider('first', async() => [candidate('1')])
    const second = new StubProvider('second', async() => [candidate('2')])
    const aggregator = createAggregator([{ provider: first }, { provider: second }], { timer })

    await aggregator.search({ keyword: 'x' }, signal())

    expect(timer.pending).toBe(0)
  })
})

describe('SourceAggregator 并发控制', () => {
  it('并发上限生效', async() => {
    let active = 0
    let maxActive = 0
    const providers = Array.from({ length: 6 }, (_, index) => new StubProvider(`p${index}`, async() => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise(resolve => setTimeout(resolve, 5))
      active -= 1
      return [candidate(`p${index}`)]
    }))
    const aggregator = createAggregator(providers.map(provider => ({ provider })), { concurrency: 2 })

    const result = await aggregator.search({ keyword: 'x' }, signal())

    expect(result.tracks).toHaveLength(6)
    expect(maxActive).toBeLessThanOrEqual(2)
  })
})
