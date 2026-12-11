import { reactive, markRaw } from '@common/utils/vueTools'
import music from '@renderer/utils/musicSdk'

// import { deduplicationList } from '@common/utils/renderer'

export declare interface ListInfo {
  list: FMD.Music.MusicInfo[]
  total: number
  page: number
  maxPage: number
  limit: number
  key: string | null
  noItemLabel: string
}

interface ListInfos extends Partial<Record<FMD.OnlineSource, ListInfo>> {
  'all': ListInfo
}

export const sources: Array<FMD.OnlineSource | 'all'> = markRaw([])

export const listInfos: ListInfos = markRaw({
  all: reactive<ListInfo>({
    page: 1,
    maxPage: 0,
    limit: 30,
    total: 0,
    list: [],
    key: null,
    noItemLabel: '',
  }),
})
export const maxPages: Partial<Record<FMD.OnlineSource, number>> = {}
for (const source of music.sources) {
  if (!music[source.id as FMD.OnlineSource]?.musicSearch) continue
  sources.push(source.id as FMD.OnlineSource)
  listInfos[source.id as FMD.OnlineSource] = reactive<ListInfo>({
    page: 1,
    maxPage: 0,
    limit: 30,
    total: 0,
    list: [],
    key: '',
    noItemLabel: '',
  })
  maxPages[source.id as FMD.OnlineSource] = 0
}
sources.push('all')
