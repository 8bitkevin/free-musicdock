import { reactive, markRaw, shallowReactive } from '@common/utils/vueTools'
import music from '@renderer/utils/musicSdk'

export type Source = FMD.OnlineSource

export const sources: FMD.OnlineSource[] = markRaw([])

for (const source of music.sources) {
  if (!music[source.id as FMD.OnlineSource]?.leaderboard?.getBoards) continue
  sources.push(source.id as FMD.OnlineSource)
}

export interface BoardItem {
  id: string
  name: string
  bangid: string
}
export interface Board {
  list: BoardItem[]
  source: FMD.OnlineSource
}
type Boards = Partial<Record<FMD.OnlineSource, Board>>

export const boards = shallowReactive<Boards>({})

export interface ListDetailInfo {
  list: FMD.Music.MusicInfoOnline[]
  total: number
  page: number
  source: FMD.OnlineSource | null
  limit: number
  key: string | null
  id: string
  noItemLabel: string
}

export const listDetailInfo = reactive<ListDetailInfo>({
  list: [],
  total: 0,
  page: 1,
  limit: 30,
  key: null,
  source: null,
  id: '',
  noItemLabel: '',
})

