import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/domain/error'
import {
  DEFAULT_LEGACY_TIMEOUT_MS,
  LegacyProvider,
  createLegacyProviders,
  parseLegacyInterval,
  type LegacyMusicInfo,
  type LegacySdkModule,
  type LegacySearchResult,
} from '../../src/domain/sources/legacy'
import type { TrackCandidate } from '../../src/domain/sources/provider'
import type { Timer, TimerHandle } from '../../src/domain/timer'

const flush = async(): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

const signal = (): AbortSignal => new AbortController().signal

const makeLegacyInfo = (overrides: Partial<LegacyMusicInfo> = {}): LegacyMusicInfo => ({
  id: '1',
  source: 'kw',
  name: 'song',
  singer: 'singer',
  interval: '03:55',
  meta: { albumName: 'album', picUrl: 'https://cdn.example/pic.jpg', songmid: '1' },
  ...overrides,
})

const makeCandidate = (): TrackCandidate => {
  const legacy = makeLegacyInfo()
  return {
    id: legacy.id,
    source: legacy.source,
    name: legacy.name,
    singer: legacy.singer,
    album: legacy.meta.albumName,
    interval: legacy.interval ?? undefined,
    durationMs: 235_000,
    meta: { legacy },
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

describe('LegacyProvider 能力与搜索', () => {
  it('按 sdk 方法推断能力', () => {
    const provider = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        musicSearch: { search: async() => ({ list: [] }) },
        getMusicUrl: async() => ({ url: 'https://cdn.example/a.mp3' }),
        getLyric: async() => ({ lyric: '' }),
        getPic: async() => 'https://cdn.example/pic.jpg',
      },
    })

    expect([...provider.capabilities].sort()).toEqual(['lyric', 'picture', 'search', 'stream'])
  })

  it('搜索映射为 TrackCandidate 并透传分页', async() => {
    const calls: Array<{ keyword: string; page?: number; limit?: number }> = []
    const legacy = makeLegacyInfo()
    const sdk: LegacySdkModule = {
      musicSearch: {
        search: async(keyword, page, limit) => {
          calls.push({ keyword, page, limit })
          return { list: [legacy] }
        },
      },
    }
    const provider = new LegacyProvider({ id: 'kw', name: '酷我', sdk })

    const result = await provider.search({ keyword: 'hello', page: 2, limit: 10 }, signal())

    expect(calls).toEqual([{ keyword: 'hello', page: 2, limit: 10 }])
    expect(result[0]).toMatchObject({
      id: '1',
      source: 'kw',
      name: 'song',
      singer: 'singer',
      album: 'album',
      durationMs: 235_000,
      interval: '03:55',
      pictureUrl: 'https://cdn.example/pic.jpg',
    })
    expect((result[0]?.meta as { legacy: LegacyMusicInfo }).legacy).toBe(legacy)
  })

  it('搜索默认页码为 1，空结果返回空数组', async() => {
    const calls: Array<{ page?: number; limit?: number }> = []
    const provider = new LegacyProvider({
      id: 'kg',
      name: '酷狗',
      sdk: {
        musicSearch: {
          search: async(_keyword, page, limit) => {
            calls.push({ page, limit })
            return { list: [] }
          },
        },
      },
    })

    expect(await provider.search({ keyword: 'x' }, signal())).toEqual([])
    expect(calls).toEqual([{ page: 1, limit: undefined }])
  })

  it('缺少搜索能力时抛 UNSUPPORTED', async() => {
    const provider = new LegacyProvider({ id: 'wy', name: '网易', sdk: {} })
    await expect(provider.search({ keyword: 'x' }, signal())).rejects.toMatchObject({ code: 'UNSUPPORTED' })
  })
})

describe('LegacyProvider 取流', () => {
  it('解包 { promise } 结果并保留 sdk 的 this', async() => {
    let capturedInfo: LegacyMusicInfo | null = null
    let capturedQuality = ''
    const candidate = makeCandidate()
    const expectedLegacy = (candidate.meta as { legacy: LegacyMusicInfo }).legacy

    class Sdk implements LegacySdkModule {
      marker = 'kw'
      getMusicUrl(info: LegacyMusicInfo, quality: string) {
        capturedInfo = info
        capturedQuality = quality
        return {
          promise: Promise.resolve({ url: 'https://cdn.example/song.mp3', type: '320k' as const }),
        }
      }
    }
    const provider = new LegacyProvider({ id: 'kw', name: '酷我', sdk: new Sdk() })

    const result = await provider.resolveStream(candidate, '128k', signal())

    expect(result).toEqual({
      url: 'https://cdn.example/song.mp3',
      providerId: 'kw',
      quality: '320k',
      expiresAt: 0,
    })
    expect(capturedInfo).toBe(expectedLegacy)
    expect(capturedQuality).toBe('128k')
  })

  it('兼容字符串与直接对象返回，URL 为空报 NOT_FOUND', async() => {
    const asString = new LegacyProvider({
      id: 'tx',
      name: 'QQ',
      sdk: { getMusicUrl: async() => 'https://cdn.example/string.mp3' },
    })
    expect(await asString.resolveStream(makeCandidate(), '128k', signal())).toMatchObject({
      url: 'https://cdn.example/string.mp3',
      quality: '128k',
    })

    const empty = new LegacyProvider({
      id: 'mg',
      name: '咪咕',
      sdk: { getMusicUrl: async() => ({ url: '' }) },
    })
    await expect(empty.resolveStream(makeCandidate(), '128k', signal())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('仅提供搜索时不宣称 stream 能力', async() => {
    const provider = new LegacyProvider({
      id: 'bd',
      name: '百度',
      sdk: { musicSearch: { search: async() => ({ list: [] }) } },
    })
    expect(provider.capabilities.has('stream')).toBe(false)
    await expect(provider.resolveStream(makeCandidate(), '128k', signal())).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    })
  })
})

describe('LegacyProvider 歌词与封面', () => {
  it('歌词补齐空字段并透传 isGetLyricx', async() => {
    let receivedFlag: boolean | undefined
    const provider = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        getLyric: (info, isGetLyricx) => {
          receivedFlag = isGetLyricx
          expect(info.id).toBe('1')
          return { promise: Promise.resolve({ lyric: '[00:00]hi', tlyric: null }) }
        },
      },
    })

    const lyric = await provider.getLyric(makeCandidate(), signal())

    expect(receivedFlag).toBe(true)
    expect(lyric).toEqual({ lyric: '[00:00]hi', tlyric: null, rlyric: null, fmdlyric: null })
  })

  it('封面为空报 NOT_FOUND，成功返回 URL', async() => {
    const empty = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: { getPic: async() => null },
    })
    await expect(empty.getPicture(makeCandidate(), signal())).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const success = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: { getPic: async() => 'https://cdn.example/p.jpg' },
    })
    expect(await success.getPicture(makeCandidate(), signal())).toBe('https://cdn.example/p.jpg')
  })
})

describe('LegacyProvider 超时、取消与错误码', () => {
  it('超时抛 TIMEOUT 并取消计时器', async() => {
    const timer = new ManualTimer()
    const provider = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: { musicSearch: { search: () => new Promise<LegacySearchResult>(() => {}) } },
      timer,
    })

    const search = provider.search({ keyword: 'x' }, signal())
    await flush()
    expect(timer.delays).toEqual([DEFAULT_LEGACY_TIMEOUT_MS])

    timer.runPending()
    await expect(search).rejects.toMatchObject({ code: 'TIMEOUT' })
  })

  it('取消后抛 CANCELLED，已取消的 signal 不触发 sdk', async() => {
    const controller = new AbortController()
    let called = 0
    const provider = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        musicSearch: {
          search: () => {
            called += 1
            return new Promise<LegacySearchResult>(() => {})
          },
        },
      },
    })

    const search = provider.search({ keyword: 'x' }, controller.signal)
    await flush()
    controller.abort()
    await expect(search).rejects.toMatchObject({ code: 'CANCELLED' })

    const preAborted = new AbortController()
    preAborted.abort()
    await expect(provider.search({ keyword: 'x' }, preAborted.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    })
    expect(called).toBe(1)
  })

  it('普通错误归类 NETWORK，歌词失败归类 NOT_FOUND，AppError 原样保留', async() => {
    const network = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        musicSearch: {
          search: async() => {
            throw new Error('socket closed')
          },
        },
      },
    })
    await expect(network.search({ keyword: 'x' }, signal())).rejects.toMatchObject({ code: 'NETWORK' })

    const lyric = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        getLyric: async() => {
          throw new Error('Get lyric failed')
        },
      },
    })
    await expect(lyric.getLyric(makeCandidate(), signal())).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const preserved = new AppError({ code: 'SOURCE_EXHAUSTED', message: 'all failed' })
    const exhausted = new LegacyProvider({
      id: 'kw',
      name: '酷我',
      sdk: {
        musicSearch: {
          search: async() => {
            throw preserved
          },
        },
      },
    })
    await expect(exhausted.search({ keyword: 'x' }, signal())).rejects.toBe(preserved)
  })
})

describe('LegacyProvider 工厂与工具', () => {
  it('为六个平台创建独立 Provider', () => {
    const definitions = ['kw', 'kg', 'tx', 'wy', 'mg', 'bd'].map(id => ({
      id,
      name: id.toUpperCase(),
      sdk: { musicSearch: { search: async() => ({ list: [] }) } },
    }))

    const providers = createLegacyProviders(definitions)

    expect(providers.map(provider => provider.id)).toEqual(['kw', 'kg', 'tx', 'wy', 'mg', 'bd'])
    expect(providers.every(provider => provider.capabilities.has('search'))).toBe(true)
  })

  it('parseLegacyInterval 解析时分秒', () => {
    expect(parseLegacyInterval('03:55')).toBe(235_000)
    expect(parseLegacyInterval('1:02:03')).toBe(3_723_000)
    expect(parseLegacyInterval('00:00')).toBeUndefined()
    expect(parseLegacyInterval('')).toBeUndefined()
    expect(parseLegacyInterval('abc')).toBeUndefined()
    expect(parseLegacyInterval(null)).toBeUndefined()
  })
})
