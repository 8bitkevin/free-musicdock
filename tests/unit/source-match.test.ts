import { describe, expect, it } from 'vitest'
import {
  MATCH_CONFIDENCE,
  findBestMatch,
  matchCandidate,
  matchTracks,
} from '../../src/domain/sources/match'
import type { TrackCandidate } from '../../src/domain/sources/provider'

const track = (overrides: Partial<TrackCandidate> = {}): TrackCandidate => ({
  id: 'target',
  source: 'kw',
  name: '晴天',
  singer: '周杰伦',
  album: '叶惠美',
  durationMs: 269_000,
  ...overrides,
})

describe('matchCandidate 置信度', () => {
  it('ISRC 相同直接 1.0 并允许自动换源', () => {
    const result = matchCandidate(
      track({ isrc: 'cna111234567' }),
      track({ id: 'other', source: 'tx', name: '完全不同的标题', isrc: 'CNA111234567' }),
    )

    expect(result).toMatchObject({ confidence: 1, reason: 'isrc', autoSwitch: true })
  })

  it('标题/歌手/时长/专辑全等为 0.95', () => {
    const result = matchCandidate(track(), track({ id: 'other', source: 'tx', durationMs: 270_000 }))

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.EXACT, reason: 'exact', autoSwitch: true })
  })

  it('标题/歌手/时长一致但专辑不同为 0.85', () => {
    const result = matchCandidate(track(), track({ id: 'other', album: '另一张专辑' }))

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.ALBUM_MISMATCH, reason: 'album-mismatch', autoSwitch: true })
  })

  it('歌手包含且专辑一致为 0.7，仍可自动换源', () => {
    const result = matchCandidate(
      track(),
      track({ id: 'other', singer: '周杰伦、费玉清', durationMs: 268_000 }),
    )

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.PARTIAL_SINGER, reason: 'partial-singer', autoSwitch: true })
  })

  it('歌手不匹配、仅标题与时长一致为 0.5，不自动换源', () => {
    const result = matchCandidate(track(), track({ id: 'other', singer: '其他歌手', durationMs: 268_000 }))

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.TITLE_DURATION, reason: 'title-duration', autoSwitch: false })
  })

  it('严格容差 3 s 失败后回退到宽松 5 s 的 0.5', () => {
    const result = matchCandidate(track(), track({ id: 'other', durationMs: 273_000 }))

    expect(result.confidence).toBe(MATCH_CONFIDENCE.TITLE_DURATION)
  })

  it('时长差超过 5 s 不命中', () => {
    const result = matchCandidate(track(), track({ id: 'other', durationMs: 280_000 }))

    expect(result).toMatchObject({ confidence: 0, reason: 'none', autoSwitch: false })
  })

  it('忽略版本标签、繁简与歌手顺序', () => {
    const result = matchCandidate(
      track({ name: '晴天 (Live)', singer: '周杰倫 & 費玉清' }),
      track({ id: 'other', name: '晴天', singer: '费玉清、周杰伦', durationMs: 270_000 }),
    )

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.EXACT, reason: 'exact' })
  })

  it('未知时长不参与标题匹配，但 ISRC 仍可命中', () => {
    const unknown = matchCandidate(track({ durationMs: 0 }), track({ id: 'other', durationMs: 0 }))
    expect(unknown.reason).toBe('none')

    const byIsrc = matchCandidate(
      track({ durationMs: 0, isrc: 'ISRC1' }),
      track({ id: 'other', durationMs: 0, isrc: 'isrc1' }),
    )
    expect(byIsrc.confidence).toBe(1)
  })

  it('空 ISRC 不视为相同', () => {
    const result = matchCandidate(track({ isrc: '  ' }), track({ id: 'other', name: '别的歌', isrc: '' }))
    expect(result.reason).toBe('none')
  })

  it('歌手部分匹配但专辑不同，降级为 0.5', () => {
    const result = matchCandidate(
      track(),
      track({ id: 'other', singer: '周杰伦、费玉清', album: '其他专辑' }),
    )

    expect(result).toMatchObject({ confidence: MATCH_CONFIDENCE.TITLE_DURATION, reason: 'title-duration' })
  })
})

describe('matchTracks / findBestMatch', () => {
  it('按置信度降序返回命中项，同分保持输入顺序', () => {
    const low = track({ id: 'low', singer: '别人', durationMs: 268_000 })
    const high = track({ id: 'high', durationMs: 269_000 })
    const mid = track({ id: 'mid', album: '另一张' })
    const tie = track({ id: 'tie', durationMs: 268_000 })

    const results = matchTracks(track(), [low, high, mid, tie])

    expect(results.map(result => result.track.id)).toEqual(['high', 'tie', 'mid', 'low'])
    expect(results.map(result => result.confidence)).toEqual([0.95, 0.95, 0.85, 0.5])
  })

  it('过滤未命中项并返回最佳匹配', () => {
    const candidates = [
      track({ id: 'far', durationMs: 400_000 }),
      track({ id: 'near', durationMs: 270_000 }),
    ]

    expect(findBestMatch(track(), candidates)?.track.id).toBe('near')
    expect(findBestMatch(track(), [track({ id: 'far', durationMs: 400_000 })])).toBeNull()
    expect(findBestMatch(track(), [])).toBeNull()
  })

  it('自定义自动换源阈值', () => {
    const albumMismatch = matchTracks(
      track(),
      [track({ id: 'other', album: '另一张' })],
      { minConfidence: 0.9 },
    )[0]

    expect(albumMismatch?.confidence).toBe(0.85)
    expect(albumMismatch?.autoSwitch).toBe(false)

    const exact = matchTracks(track(), [track({ id: 'other' })], { minConfidence: 0.9 })[0]
    expect(exact?.autoSwitch).toBe(true)
  })
})
