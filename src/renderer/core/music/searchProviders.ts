// 渲染层搜索音源接线：把旧 musicSdk 的 search 包装为 Provider，
// 交给 SourceAggregator 统一做并发、超时、取消与健康度记录。

import music from '@renderer/utils/musicSdk'
import { AppError } from '@domain/error'
import { SourceAggregator } from '@domain/sources/aggregate'
import { SourceRegistry } from '@domain/sources/registry'
import type { MusicProvider } from '@domain/sources/provider'
import { sourceHealth } from './sourceHealth'
import { createSearchMetadataKey, toTrackCandidate, type LegacySearchResult } from './searchSources'

interface SdkSource {
  id: FMD.OnlineSource
  name: string
}

const metadata = new Map<string, LegacySearchResult>()

export const searchRegistry = new SourceRegistry()
export const searchAggregator = new SourceAggregator({
  registry: searchRegistry,
  health: sourceHealth,
})

const legacySources = music.sources as SdkSource[]

for (const [index, source] of legacySources.entries()) {
  const sdk = music[source.id]
  if (!sdk?.musicSearch) continue
  const provider: MusicProvider = {
    id: source.id,
    name: source.name,
    capabilities: new Set(['search']),
    async search(query, signal) {
      if (signal.aborted) throw new AppError({ code: 'CANCELLED', message: 'search cancelled', retryable: false })
      const page = query.page ?? 1
      const result = await sdk.musicSearch.search(query.keyword, page, query.limit ?? 30, 0, signal) as LegacySearchResult
      if (signal.aborted) throw new AppError({ code: 'CANCELLED', message: 'search cancelled', retryable: false })
      metadata.set(createSearchMetadataKey(source.id, query.keyword, page), {
        ...result,
        source: source.id,
      })
      return result.list.map(toTrackCandidate)
    },
    async resolveStream() {
      throw new AppError({
        code: 'UNSUPPORTED',
        message: `search provider ${source.id} does not resolve streams`,
        details: { providerId: source.id },
      })
    },
  }
  searchRegistry.register(provider, { priority: legacySources.length - index })
}

export const searchableSources = (): string[] => searchRegistry.withCapability('search').map(provider => provider.id)

export const getSearchMetadata = (source: string, keyword: string, page: number): LegacySearchResult | undefined => {
  return metadata.get(createSearchMetadataKey(source, keyword, page))
}

export const clearSearchMetadata = (): void => {
  metadata.clear()
}
