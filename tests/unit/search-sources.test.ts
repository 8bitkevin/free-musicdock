import { describe, expect, it } from 'vitest'
import { createSearchMetadataKey, toTrackCandidate } from '@renderer/core/music/searchSources'

describe('搜索音源适配', () => {
  it('元数据 key 区分音源、关键词与页码', () => {
    expect(createSearchMetadataKey('kw', 'jay', 1)).not.toBe(createSearchMetadataKey('kw', 'jay', 2))
    expect(createSearchMetadataKey('kw', 'jay', 1)).not.toBe(createSearchMetadataKey('tx', 'jay', 1))
  })

  it('把旧 MusicInfo 转成 Provider 候选', () => {
    const candidate = toTrackCandidate({
      id: 'kw_123',
      name: '晴天',
      singer: '周杰伦',
      source: 'kw',
      interval: '04:29',
      meta: { songmid: '123', albumName: '叶惠美' },
    } as never)

    expect(candidate).toMatchObject({
      id: 'kw_123',
      source: 'kw',
      name: '晴天',
      singer: '周杰伦',
      interval: '04:29',
      meta: { songmid: '123', albumName: '叶惠美' },
    })
  })

  it('缺少 meta 时使用空对象', () => {
    const candidate = toTrackCandidate({
      id: 'tx_1',
      name: 'Song',
      singer: 'Singer',
      source: 'tx',
      interval: '',
    } as never)
    expect(candidate.meta).toEqual({})
  })
})
