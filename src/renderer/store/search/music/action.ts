import { markRaw } from '@common/utils/vueTools'
import music from '@renderer/utils/musicSdk'
import { deduplicationList, toNewMusicInfo } from '@renderer/utils'
import { sortInsert, similar } from '@common/utils/common'
import { toAppError, isAppError } from '@domain/error'
import { sourceHealth } from '@renderer/core/music/sourceHealth'
import {
  clearSearchMetadata,
  getSearchMetadata,
  searchableSources,
  searchAggregator,
} from '@renderer/core/music/searchProviders'

import { sources, maxPages, listInfos } from './state'

interface SearchResult {
  list: FMD.Music.MusicInfo[]
  allPage: number
  limit: number
  total: number
  source: FMD.OnlineSource
}


/**
 * 按搜索关键词重新排序列表
 * @param list 歌曲列表
 * @param keyword 搜索关键词
 * @returns 排序后的列表
 */
const handleSortList = (list: FMD.Music.MusicInfo[], keyword: string) => {
  const arr: Array<{ num: number, data: FMD.Music.MusicInfo }> = []
  for (const item of list) {
    sortInsert(arr, {
      num: similar(keyword, `${item.name} ${item.singer}`),
      data: item,
    })
  }
  return arr.map(item => item.data).reverse()
}


const setLists = (results: SearchResult[], page: number, text: string): FMD.Music.MusicInfo[] => {
  let pages = []
  let totals = []
  let limit = 0
  let list = []
  for (const source of results) {
    maxPages[source.source] = source.allPage
    limit = Math.max(source.limit, limit)
    if (source.allPage < page) continue
    list.push(...source.list)
    pages.push(source.allPage)
    totals.push(source.total)
  }
  list = deduplicationList(list.map(s => markRaw(toNewMusicInfo(s))))
  let listInfo = listInfos.all
  listInfo.maxPage = Math.max(0, ...pages)
  const total = Math.max(0, ...totals)
  if (page == 1 || (total && list.length)) listInfo.total = total
  else listInfo.total = limit * page
  // listInfo.limit = limit
  listInfo.page = page
  listInfo.list = handleSortList(list, text)
  if (text && !list.length && page == 1) listInfo.noItemLabel = window.i18n.t('no_item')
  else listInfo.noItemLabel = ''
  return listInfo.list
}

const setList = (datas: SearchResult, page: number, text: string): FMD.Music.MusicInfo[] => {
  // console.log(datas.source, datas.list)
  let listInfo = listInfos[datas.source]!
  listInfo.list = deduplicationList(datas.list.map(s => markRaw(toNewMusicInfo(s))))
  if (page == 1 || (datas.total && datas.list.length)) listInfo.total = datas.total
  else listInfo.total = datas.limit * page
  listInfo.maxPage = datas.allPage
  listInfo.page = page
  listInfo.limit = datas.limit
  if (text && !datas.list.length && page == 1) listInfo.noItemLabel = window.i18n.t('no_item')
  else listInfo.noItemLabel = ''
  return listInfo.list
}

export const resetListInfo = (sourceId: FMD.OnlineSource | 'all'): [] => {
  let listInfo = listInfos[sourceId]
  if (!listInfo) return []
  listInfo.list = []
  listInfo.page = 0
  listInfo.maxPage = 0
  listInfo.total = 0
  listInfo.noItemLabel = ''
  return []
}

let aggregateController: AbortController | null = null

const isCancelled = (error: unknown): boolean => isAppError(error) && error.code === 'CANCELLED'

export const search = async(text: string, page: number, sourceId: FMD.OnlineSource | 'all'): Promise<FMD.Music.MusicInfo[]> => {
  const listInfo = listInfos[sourceId]
  if (!listInfo) return []
  if (!text) return resetListInfo(sourceId)
  const key = `${page}__${text}`
  if (sourceId == 'all') {
    listInfo.noItemLabel = window.i18n.t('list__loading')
    listInfo.key = key
    aggregateController?.abort()
    const controller = new AbortController()
    aggregateController = controller
    clearSearchMetadata()
    try {
      const result = await searchAggregator.search({ keyword: text, page, limit: listInfo.limit }, controller.signal)
      if (key != listInfo.key) return []
      const results: SearchResult[] = []
      for (const source of sources) {
        if (source == 'all') continue
        const metadata = getSearchMetadata(source, text, page)
        if (metadata) results.push(metadata)
      }
      if (!results.length) {
        resetListInfo('all')
        const unavailable = result.providerCount === 0 && searchableSources().length > 0
        listInfo.noItemLabel = window.i18n.t(result.failures.length || unavailable ? 'list__load_failed' : 'no_item')
        return []
      }
      return setLists(results, page, text)
    } catch (error) {
      if (isCancelled(error) || key != listInfo.key) return []
      resetListInfo('all')
      listInfo.noItemLabel = window.i18n.t('list__load_failed')
      throw error
    } finally {
      if (aggregateController === controller) aggregateController = null
    }
  } else {
    if (listInfo.key == key && listInfo.list.length) return listInfo.list
    listInfo.noItemLabel = window.i18n.t('list__loading')
    listInfo.key = key
    const startedAt = Date.now()
    return music[sourceId].musicSearch.search(text, page, listInfo.limit).then((data: SearchResult) => {
      sourceHealth.recordSuccess(sourceId, Math.max(0, Date.now() - startedAt))
      if (key != listInfo.key) return []
      return setList(data, page, text)
    }).catch((error: unknown) => {
      sourceHealth.recordFailure(sourceId, toAppError(error, 'NETWORK'), Math.max(0, Date.now() - startedAt))
      if (key != listInfo.key) return []
      resetListInfo(sourceId)
      listInfo.noItemLabel = window.i18n.t('list__load_failed')
      throw error
    })
  }
}

