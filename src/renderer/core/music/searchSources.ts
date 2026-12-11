// 旧版搜索结果的轻量适配：保持现有分页/总数结构，同时转换为 Provider 候选。

import type { TrackCandidate } from '@domain/sources/provider'

export interface LegacySearchResult {
  list: FMD.Music.MusicInfo[]
  allPage: number
  limit: number
  total: number
  source: FMD.OnlineSource
}

export const createSearchMetadataKey = (source: string, keyword: string, page: number): string => {
  return `${source}\u0000${keyword}\u0000${page}`
}

export const toTrackCandidate = (info: FMD.Music.MusicInfo): TrackCandidate => ({
  id: info.id,
  source: info.source,
  name: info.name,
  singer: info.singer,
  interval: info.interval ?? undefined,
  meta: (info.meta ?? {}) as unknown as Record<string, unknown>,
})
