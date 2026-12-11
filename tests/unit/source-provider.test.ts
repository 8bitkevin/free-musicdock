import { describe, expect, it } from 'vitest'
import { AppError, isAppError, toAppError } from '../../src/domain/error'
import {
  assertCapability,
  hasCapability,
  type Capability,
  type MusicProvider,
  type Quality,
  type SearchQuery,
  type StreamResult,
  type TrackCandidate,
  type TrackRef,
} from '../../src/domain/sources/provider'
import { SourceRegistry } from '../../src/domain/sources/registry'

class FakeProvider implements MusicProvider {
  readonly capabilities: ReadonlySet<Capability>
  readonly calls: string[] = []

  constructor(
    readonly id: string,
    readonly name: string,
    capabilities: Capability[],
  ) {
    this.capabilities = new Set(capabilities)
  }

  async search(query: SearchQuery): Promise<TrackCandidate[]> {
    this.calls.push(`search:${query.keyword}`)
    return [{ id: 'track-1', source: this.id, name: query.keyword, singer: 'singer' }]
  }

  async resolveStream(track: TrackRef, quality: Quality): Promise<StreamResult> {
    this.calls.push(`stream:${track.id}`)
    return { url: `https://cdn.example/${track.id}`, providerId: this.id, quality, expiresAt: 0 }
  }
}

describe('AppError', () => {
  it('保留 code、message、cause 与 details，并按错误码设置可重试', () => {
    const cause = new Error('socket closed')
    const error = new AppError({
      code: 'NETWORK',
      message: 'request failed',
      cause,
      details: { url: 'https://example.com' },
    })

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('AppError')
    expect(error.code).toBe('NETWORK')
    expect(error.message).toBe('request failed')
    expect(error.cause).toBe(cause)
    expect(error.retryable).toBe(true)
    expect(error.details).toEqual({ url: 'https://example.com' })
  })

  it('不可重试错误与显式覆盖', () => {
    expect(new AppError({ code: 'NOT_FOUND' }).retryable).toBe(false)
    expect(new AppError({ code: 'TIMEOUT' }).retryable).toBe(true)
    expect(new AppError({ code: 'TIMEOUT', retryable: false }).retryable).toBe(false)
    expect(new AppError({ code: 'PERMISSION' }).message).toBe('PERMISSION')
  })

  it('isAppError 与 toAppError 归一化未知错误', () => {
    const appError = new AppError({ code: 'UNSUPPORTED' })
    expect(isAppError(appError)).toBe(true)
    expect(isAppError(new Error('x'))).toBe(false)
    expect(toAppError(appError)).toBe(appError)

    const wrapped = toAppError(new Error('boom'), 'NETWORK')
    expect(wrapped.code).toBe('NETWORK')
    expect(wrapped.message).toBe('boom')
    expect(wrapped.cause).toBeInstanceOf(Error)

    expect(toAppError('plain failure').code).toBe('INTERNAL')
    expect(toAppError('plain failure').message).toBe('plain failure')
  })
})

describe('SourceRegistry', () => {
  it('注册假 Provider 并可查询与调用契约方法', async () => {
    const registry = new SourceRegistry()
    const provider = new FakeProvider('fake', 'Fake', ['search', 'stream'])
    registry.register(provider)

    expect(registry.size).toBe(1)
    expect(registry.has('fake')).toBe(true)
    expect(registry.get('fake')).toBe(provider)
    expect(registry.enabled()).toEqual([provider])

    const tracks = await provider.search({ keyword: 'hello' })
    expect(tracks[0]).toMatchObject({ id: 'track-1', source: 'fake', name: 'hello', singer: 'singer' })
    const stream = await provider.resolveStream({ id: 'track-1', source: 'fake' }, '320k')
    expect(stream.providerId).toBe('fake')
    expect(stream.quality).toBe('320k')
    expect(provider.calls).toEqual(['search:hello', 'stream:track-1'])
  })

  it('按优先级降序、同优先级按注册顺序排序', () => {
    const registry = new SourceRegistry()
    const first = new FakeProvider('first', 'First', ['search'])
    const high = new FakeProvider('high', 'High', ['search'])
    const second = new FakeProvider('second', 'Second', ['search'])

    registry.register(first)
    registry.register(high, { priority: 10 })
    registry.register(second)

    expect(registry.list().map(provider => provider.id)).toEqual(['high', 'first', 'second'])
    expect(registry.enabled().map(provider => provider.id)).toEqual(['high', 'first', 'second'])
  })

  it('禁用后不出现在 enabled 与能力查询中', () => {
    const registry = new SourceRegistry()
    const provider = new FakeProvider('fake', 'Fake', ['search', 'lyric'])
    registry.register(provider)

    expect(registry.isEnabled('fake')).toBe(true)
    expect(registry.setEnabled('fake', false)).toBe(true)
    expect(registry.isEnabled('fake')).toBe(false)
    expect(registry.list()).toEqual([provider])
    expect(registry.enabled()).toEqual([])
    expect(registry.withCapability('search')).toEqual([])
    expect(registry.setEnabled('missing', false)).toBe(false)
  })

  it('能力过滤只返回具备该能力的启用源', () => {
    const registry = new SourceRegistry()
    const searchOnly = new FakeProvider('search-only', 'Search', ['search'])
    const lyricOnly = new FakeProvider('lyric-only', 'Lyric', ['lyric', 'search'])
    const disabled = new FakeProvider('disabled', 'Disabled', ['search'])

    registry.register(searchOnly, { priority: 1 })
    registry.register(lyricOnly, { priority: 5 })
    registry.register(disabled, { priority: 9, enabled: false })

    expect(registry.withCapability('search').map(provider => provider.id)).toEqual(['lyric-only', 'search-only'])
    expect(registry.withCapability('lyric').map(provider => provider.id)).toEqual(['lyric-only'])
    expect(registry.withCapability('comments')).toEqual([])
  })

  it('拒绝空 id、重复 id 与非法优先级', () => {
    const registry = new SourceRegistry()
    expect(() => registry.register(new FakeProvider('', 'Empty', []))).toThrowError(AppError)
    expect(() => registry.register(new FakeProvider('dup', 'A', []))).not.toThrow()
    expect(() => registry.register(new FakeProvider('dup', 'B', []))).toThrowError(/already registered/)
    expect(() => registry.register(new FakeProvider('nan', 'NaN', []), { priority: Number.NaN })).toThrowError(AppError)

    try {
      registry.register(new FakeProvider('dup', 'B', []))
    } catch (error) {
      expect(isAppError(error)).toBe(true)
      expect((error as AppError).code).toBe('INVALID_INPUT')
    }
  })

  it('支持注销与清空', () => {
    const registry = new SourceRegistry()
    registry.register(new FakeProvider('a', 'A', ['search']))
    registry.register(new FakeProvider('b', 'B', ['search']))

    expect(registry.unregister('a')).toBe(true)
    expect(registry.unregister('a')).toBe(false)
    expect(registry.size).toBe(1)
    expect(registry.get('a')).toBeUndefined()

    registry.clear()
    expect(registry.size).toBe(0)
    expect(registry.list()).toEqual([])
  })
})

describe('Provider 能力校验', () => {
  it('hasCapability 与 assertCapability', () => {
    const provider = new FakeProvider('fake', 'Fake', ['search'])

    expect(hasCapability(provider, 'search')).toBe(true)
    expect(hasCapability(provider, 'stream')).toBe(false)
    expect(() => assertCapability(provider, 'search')).not.toThrow()

    try {
      assertCapability(provider, 'lyric')
      throw new Error('expected assertCapability to throw')
    } catch (error) {
      expect(isAppError(error)).toBe(true)
      expect((error as AppError).code).toBe('UNSUPPORTED')
      expect((error as AppError).details).toEqual({ providerId: 'fake', capability: 'lyric' })
    }
  })
})
