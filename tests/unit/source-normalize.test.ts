import { describe, expect, it } from 'vitest'
import {
  TRADITIONAL_TO_SIMPLIFIED,
  fingerprintTrack,
  normalizeCandidate,
  normalizeSingers,
  normalizeText,
  normalizeUnicode,
  parseIntervalMs,
  resolveDurationMs,
  splitSingers,
  stripVersionTags,
  toSimplified,
} from '../../src/domain/sources/normalize'
import type { TrackCandidate } from '../../src/domain/sources/provider'

const makeCandidate = (overrides: Partial<TrackCandidate> = {}): TrackCandidate => ({
  id: '1',
  source: 'kw',
  name: '晴天',
  singer: '周杰伦',
  album: '叶惠美',
  durationMs: 269_000,
  ...overrides,
})

describe('normalizeUnicode / 简繁', () => {
  it('执行 NFKC、折叠空白并去首尾空格', () => {
    expect(normalizeUnicode('  ＡＢＣ   ①  ')).toBe('ABC 1')
  })

  it('把常用繁体映射为简体', () => {
    expect(toSimplified('張學友')).toBe('张学友')
    expect(toSimplified('周杰倫')).toBe('周杰伦')
    expect(toSimplified('abc')).toBe('abc')
    expect(TRADITIONAL_TO_SIMPLIFIED['張']).toBe('张')
  })

  it('匹配文本统一小写并去版本标签', () => {
    expect(normalizeText('ＡＢＣ (Live)')).toBe('abc')
    expect(normalizeText('張學友 - Remix')).toBe('张学友')
  })
})

describe('stripVersionTags', () => {
  it('移除括号内的版本标签', () => {
    expect(stripVersionTags('晴天 (Live)')).toBe('晴天')
    expect(stripVersionTags('晴天（伴奏）')).toBe('晴天')
    expect(stripVersionTags('晴天【Remix】')).toBe('晴天')
    expect(stripVersionTags('Hello (Instrumental)')).toBe('Hello')
    expect(stripVersionTags('Hello (Cover)')).toBe('Hello')
    expect(stripVersionTags('Song (Live at Tokyo)')).toBe('Song')
  })

  it('移除尾部分隔符标签，不误伤标题开头的 Live', () => {
    expect(stripVersionTags('晴天 - Live')).toBe('晴天')
    expect(stripVersionTags('晴天 — Remastered')).toBe('晴天')
    expect(stripVersionTags('Live Forever')).toBe('Live Forever')
    expect(stripVersionTags('晴天')).toBe('晴天')
  })
})

describe('歌手与时长', () => {
  it('按多种分隔符拆分歌手', () => {
    expect(splitSingers('A、B & C;D；E|F/G')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
  })

  it('歌手去重并排序，以顿号连接', () => {
    expect(normalizeSingers('B & A')).toBe('A、B')
    expect(normalizeSingers('A、a、B')).toBe('A、B')
    const normalized = normalizeSingers('周杰倫、張學友').split('、').map(toSimplified)
    expect(new Set(normalized)).toEqual(new Set(['张学友', '周杰伦']))
  })

  it('解析 mm:ss 与 hh:mm:ss', () => {
    expect(parseIntervalMs('03:55')).toBe(235_000)
    expect(parseIntervalMs('1:02:03')).toBe(3_723_000)
    expect(parseIntervalMs('00:00')).toBeUndefined()
    expect(parseIntervalMs('')).toBeUndefined()
    expect(parseIntervalMs('abc')).toBeUndefined()
  })

  it('时长优先使用 durationMs，否则回退 interval', () => {
    expect(resolveDurationMs({ durationMs: 1234.6, interval: '03:55' })).toBe(1235)
    expect(resolveDurationMs({ interval: '03:55' })).toBe(235_000)
    expect(resolveDurationMs({})).toBe(0)
  })
})

describe('normalizeCandidate / fingerprintTrack', () => {
  it('归一化展示字段并补全时长', () => {
    const normalized = normalizeCandidate(makeCandidate({
      name: 'ＡＢＣ (Live)',
      singer: 'B & A',
      interval: '03:55',
      durationMs: undefined,
    }))

    expect(normalized.name).toBe('ABC (Live)')
    expect(normalized.singer).toBe('A、B')
    expect(normalized.durationMs).toBe(235_000)
  })

  it('指纹忽略版本标签、歌手顺序与大小写', () => {
    const first = fingerprintTrack(makeCandidate({ name: '晴天 (Live)', singer: 'B & A' }))
    const second = fingerprintTrack(makeCandidate({ name: '晴天 - Remix', singer: 'a / b' }))

    expect(first.title).toBe('晴天')
    expect(first).toEqual(second)
  })
})
