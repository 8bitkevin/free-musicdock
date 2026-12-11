import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/domain/error'
import { StreamResolver, isValidStreamUrl, type StreamCache, type StreamCacheEntry, type StreamRequest, type Timer, type TimerHandle } from '../../src/domain/playback/resolver'
import type { Capability, MusicProvider, Quality, StreamResult, TrackCandidate, TrackRef } from '../../src/domain/sources/provider'
import { SourceRegistry } from '../../src/domain/sources/registry'

const track: TrackRef = { id: 'track-1', source: 'p1' }
const quality: Quality = '320k'

const makeResult = (url: string, providerId: string, expiresAt = 0): StreamResult => ({
  url,
  providerId,
  quality,
  expiresAt,
})

const makeRequest = (requestId: string, signal: AbortSignal, preferredProviderId?: string): StreamRequest => ({
  requestId,
  track,
  quality,
  signal,
  preferredProviderId,
})

const flush = async(): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type ResolveBehavior = (track: TrackRef, quality: Quality, signal: AbortSignal) => Promise<StreamResult>

class StubProvider implements MusicProvider {
  readonly name: string
  readonly capabilities: ReadonlySet<Capability>
  calls = 0
  lastSignal: AbortSignal | null = null

  constructor(
    readonly id: string,
    private readonly behavior: ResolveBehavior,
    capabilities: Capability[] = ['stream'],
  ) {
    this.name = id
    this.capabilities = new Set(capabilities)
  }

  async search(): Promise<TrackCandidate[]> {
    return []
  }

  async resolveStream(candidate: TrackRef, candidateQuality: Quality, signal: AbortSignal): Promise<StreamResult> {
    this.calls += 1
    this.lastSignal = signal
    return this.behavior(candidate, candidateQuality, signal)
  }
}

class MemoryCache implements StreamCache {
  readonly entries = new Map<string, StreamCacheEntry>()
  getCount = 0
  setCount = 0
  failGet = false
  failSet = false

  async get(candidate: TrackRef, providerId: string, candidateQuality: Quality): Promise<StreamCacheEntry | null> {
    this.getCount += 1
    if (this.failGet) throw new Error('cache read failed')
    return this.entries.get(this.key(candidate, providerId, candidateQuality)) ?? null
  }

  async set(
    candidate: TrackRef,
    providerId: string,
    candidateQuality: Quality,
    entry: StreamCacheEntry,
  ): Promise<void> {
    this.setCount += 1
    if (this.failSet) throw new Error('cache write failed')
    this.entries.set(this.key(candidate, providerId, candidateQuality), entry)
  }

  private key(candidate: TrackRef, providerId: string, candidateQuality: Quality): string {
    return `${candidate.id}:${providerId}:${candidateQuality}`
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

  runPending(): void {
    const tasks = this.tasks
    this.tasks = []
    for (const task of tasks) {
      if (!task.cancelled) task.callback()
    }
  }

  get delays(): number[] {
    return this.tasks.map(task => task.delayMs)
  }
}

const createRegistry = (...providers: Array<{ provider: MusicProvider; priority?: number }>): SourceRegistry => {
  const registry = new SourceRegistry()
  for (const item of providers) {
    registry.register(item.provider, { priority: item.priority })
  }
  return registry
}

describe('StreamResolver 缓存', () => {
  it('未过期缓存直接返回且不调用 Provider', async() => {
    const cache = new MemoryCache()
    cache.entries.set(`${track.id}:p1:${quality}`, {
      url: 'https://cdn.example/cached.mp3',
      providerId: 'p1',
      quality,
      expiresAt: 2000,
    })
    const provider = new StubProvider('p1', async() => makeResult('https://cdn.example/fresh.mp3', 'p1'))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider }),
      cache,
      now: () => 1000,
    })

    const result = await resolver.resolve(makeRequest('req-1', new AbortController().signal))

    expect(result).toMatchObject({
      url: 'https://cdn.example/cached.mp3',
      providerId: 'p1',
      quality,
      fromCache: true,
    })
    expect(provider.calls).toBe(0)
    expect(cache.setCount).toBe(0)
  })

  it('缓存过期后重新解析并写回', async() => {
    const cache = new MemoryCache()
    cache.entries.set(`${track.id}:p1:${quality}`, {
      url: 'https://cdn.example/expired.mp3',
      providerId: 'p1',
      quality,
      expiresAt: 500,
    })
    const provider = new StubProvider('p1', async() => makeResult('https://cdn.example/fresh.mp3', 'p1', 9000))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider }),
      cache,
      now: () => 1000,
    })

    const result = await resolver.resolve(makeRequest('req-2', new AbortController().signal))

    expect(result.fromCache).toBe(false)
    expect(result.url).toBe('https://cdn.example/fresh.mp3')
    expect(provider.calls).toBe(1)
    expect(cache.entries.get(`${track.id}:p1:${quality}`)).toMatchObject({
      url: 'https://cdn.example/fresh.mp3',
      providerId: 'p1',
      expiresAt: 9000,
    })
  })

  it('缓存读写失败不影响解析', async() => {
    const cache = new MemoryCache()
    cache.failGet = true
    cache.failSet = true
    const provider = new StubProvider('p1', async() => makeResult('https://cdn.example/a.mp3', 'p1'))
    const resolver = new StreamResolver({ providers: createRegistry({ provider }), cache })

    const result = await resolver.resolve(makeRequest('req-3', new AbortController().signal))

    expect(result.url).toBe('https://cdn.example/a.mp3')
    expect(provider.calls).toBe(1)
  })

  it('缓存中的非法 URL 会被忽略', async() => {
    const cache = new MemoryCache()
    cache.entries.set(`${track.id}:p1:${quality}`, {
      url: 'ftp://cdn.example/a.mp3',
      providerId: 'p1',
      quality,
      expiresAt: 0,
    })
    const provider = new StubProvider('p1', async() => makeResult('https://cdn.example/a.mp3', 'p1'))
    const resolver = new StreamResolver({ providers: createRegistry({ provider }), cache })

    const result = await resolver.resolve(makeRequest('req-4', new AbortController().signal))

    expect(result.fromCache).toBe(false)
    expect(provider.calls).toBe(1)
  })
})

describe('StreamResolver 换源与校验', () => {
  it('首个 Provider 失败后按优先级换源', async() => {
    const failing = new StubProvider('failing', async() => {
      throw new AppError({ code: 'NETWORK', message: 'boom' })
    })
    const success = new StubProvider('success', async() => makeResult('https://cdn.example/ok.mp3', 'success'))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: failing, priority: 10 }, { provider: success }),
    })

    const result = await resolver.resolve(makeRequest('req-5', new AbortController().signal))

    expect(result.providerId).toBe('success')
    expect(failing.calls).toBe(1)
    expect(success.calls).toBe(1)
  })

  it('优先尝试 preferredProviderId', async() => {
    const preferred = new StubProvider('preferred', async() => makeResult('https://cdn.example/preferred.mp3', 'preferred'))
    const high = new StubProvider('high', async() => makeResult('https://cdn.example/high.mp3', 'high'))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: preferred, priority: 1 }, { provider: high, priority: 10 }),
    })

    const result = await resolver.resolve(makeRequest('req-6', new AbortController().signal, 'preferred'))

    expect(result.providerId).toBe('preferred')
    expect(preferred.calls).toBe(1)
    expect(high.calls).toBe(0)
  })

  it('非法协议或过短 URL 会换源，全部无效时报 SOURCE_EXHAUSTED', async() => {
    const invalid = new StubProvider('invalid', async() => makeResult('ftp://cdn.example/a.mp3', 'invalid'))
    const valid = new StubProvider('valid', async() => makeResult('https://cdn.example/a.mp3', 'valid'))
    const registry = createRegistry({ provider: invalid, priority: 10 }, { provider: valid })
    const resolver = new StreamResolver({ providers: registry })

    await expect(resolver.resolve(makeRequest('req-7', new AbortController().signal))).resolves.toMatchObject({
      providerId: 'valid',
    })

    expect(isValidStreamUrl('https://cdn.example/a.mp3')).toBe(true)
    expect(isValidStreamUrl('ftp://cdn.example/a.mp3')).toBe(false)
    expect(isValidStreamUrl('http://')).toBe(false)
    expect(isValidStreamUrl('https://cdn.example/' + 'a'.repeat(5000))).toBe(false)

    const broken = new StubProvider('broken', async() => makeResult('ftp://cdn.example/a.mp3', 'broken'))
    const brokenResolver = new StreamResolver({ providers: createRegistry({ provider: broken }) })
    await expect(brokenResolver.resolve(makeRequest('req-8', new AbortController().signal))).rejects.toMatchObject({
      code: 'SOURCE_EXHAUSTED',
    })
  })

  it('HEAD 探活失败时换源，成功时保留', async() => {
    const unreachable = new StubProvider('unreachable', async() => makeResult('https://cdn.example/bad.mp3', 'unreachable'))
    const reachable = new StubProvider('reachable', async() => makeResult('https://cdn.example/good.mp3', 'reachable'))
    const probed: string[] = []
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: unreachable, priority: 10 }, { provider: reachable }),
      probe: async url => {
        probed.push(url)
        return url.includes('good')
      },
    })

    const result = await resolver.resolve(makeRequest('req-9', new AbortController().signal))

    expect(result.providerId).toBe('reachable')
    expect(probed).toEqual(['https://cdn.example/bad.mp3', 'https://cdn.example/good.mp3'])
  })

  it('所有 Provider 失败时汇总错误码', async() => {
    const network = new StubProvider('network', async() => {
      throw new AppError({ code: 'NETWORK', message: 'boom' })
    })
    const notFound = new StubProvider('not-found', async() => {
      throw new AppError({ code: 'NOT_FOUND', message: 'missing' })
    })
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: network, priority: 10 }, { provider: notFound }),
    })

    try {
      await resolver.resolve(makeRequest('req-10', new AbortController().signal))
      throw new Error('expected resolver to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe('SOURCE_EXHAUSTED')
      expect((error as AppError).details).toMatchObject({ failures: ['NETWORK', 'NOT_FOUND'] })
    }
  })

  it('没有可用 Provider 时直接报 SOURCE_EXHAUSTED', async() => {
    const resolver = new StreamResolver({ providers: new SourceRegistry() })

    await expect(resolver.resolve(makeRequest('req-11', new AbortController().signal))).rejects.toMatchObject({
      code: 'SOURCE_EXHAUSTED',
    })
  })
})

describe('StreamResolver 超时与取消', () => {
  it('Provider 超时后换源', async() => {
    const timer = new ManualTimer()
    const slow = new StubProvider('slow', () => new Promise<StreamResult>(() => {}))
    const fast = new StubProvider('fast', async() => makeResult('https://cdn.example/fast.mp3', 'fast'))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: slow, priority: 10 }, { provider: fast }),
      timer,
    })

    const promise = resolver.resolve(makeRequest('req-12', new AbortController().signal))
    await flush()
    expect(timer.delays).toContain(3000)
    timer.runPending()

    await expect(promise).resolves.toMatchObject({ providerId: 'fast' })
    expect(slow.calls).toBe(1)
  })

  it('全部超时后汇总为 SOURCE_EXHAUSTED(TIMEOUT)', async() => {
    const timer = new ManualTimer()
    const first = new StubProvider('slow-1', () => new Promise<StreamResult>(() => {}))
    const second = new StubProvider('slow-2', () => new Promise<StreamResult>(() => {}))
    const resolver = new StreamResolver({
      providers: createRegistry({ provider: first, priority: 10 }, { provider: second }),
      timer,
    })

    const promise = resolver.resolve(makeRequest('req-13', new AbortController().signal))
    await flush()
    timer.runPending()
    await flush()
    timer.runPending()

    try {
      await promise
      throw new Error('expected resolver to throw')
    } catch (error) {
      expect((error as AppError).code).toBe('SOURCE_EXHAUSTED')
      expect((error as AppError).details).toMatchObject({ failures: ['TIMEOUT', 'TIMEOUT'] })
    }
  })

  it('已取消的 signal 不会调用 Provider', async() => {
    const controller = new AbortController()
    controller.abort()
    const provider = new StubProvider('p1', async() => makeResult('https://cdn.example/a.mp3', 'p1'))
    const resolver = new StreamResolver({ providers: createRegistry({ provider }) })

    await expect(resolver.resolve(makeRequest('req-14', controller.signal))).rejects.toMatchObject({
      code: 'CANCELLED',
    })
    expect(provider.calls).toBe(0)
  })

  it('解析过程中取消会立即拒绝且不写缓存', async() => {
    const cache = new MemoryCache()
    const controller = new AbortController()
    const provider = new StubProvider('p1', () => new Promise<StreamResult>(() => {}))
    const resolver = new StreamResolver({ providers: createRegistry({ provider }), cache })

    const promise = resolver.resolve(makeRequest('req-15', controller.signal))
    await flush()
    controller.abort()

    await expect(promise).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(cache.setCount).toBe(0)
  })

  it('过期 requestId 的结果会被丢弃', async() => {
    const pending = deferred<StreamResult>()
    const slow = new StubProvider('slow', () => pending.promise)
    const fast = new StubProvider('fast', async() => makeResult('https://cdn.example/fast.mp3', 'fast'))
    const registry = createRegistry({ provider: slow, priority: 10 }, { provider: fast })
    const resolver = new StreamResolver({ providers: registry })

    const first = resolver.resolve(makeRequest('req-16', new AbortController().signal, 'slow'))
    await flush()
    expect(slow.calls).toBe(1)

    const second = await resolver.resolve(makeRequest('req-17', new AbortController().signal, 'fast'))
    expect(second.providerId).toBe('fast')

    pending.resolve(makeResult('https://cdn.example/slow.mp3', 'slow'))
    await expect(first).rejects.toMatchObject({ code: 'CANCELLED' })
  })
})
