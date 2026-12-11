import { LIST_IDS } from '@common/constants'
import { arrPush, arrPushByPosition } from '@common/utils/common'
import { getRepositories } from '../../v3'
import type { MusicInfoLike, PlaylistMusicItem } from '@root/infrastructure/sqlite/repositories'

let userLists: FMD.DBService.UserListInfo[] | undefined
const musicLists = new Map<string, FMD.Music.MusicInfo[]>()
const rawPoss = new Map<string, number>()

const toMusicInfoLike = (info: FMD.Music.MusicInfo): MusicInfoLike => ({
  id: info.id,
  name: info.name,
  singer: info.singer,
  source: info.source ?? undefined,
  interval: info.interval ?? undefined,
  meta: info.meta as unknown as MusicInfoLike['meta'],
})

const toMusicInfo = (item: PlaylistMusicItem<MusicInfoLike>): FMD.Music.MusicInfo => {
  const info = item.musicInfo
  if (!info) {
    return { id: '', name: '', singer: '', source: 'local', interval: '', meta: {} } as unknown as FMD.Music.MusicInfo
  }
  return {
    id: info.id,
    name: info.name,
    singer: info.singer,
    source: info.source as FMD.OnlineSource,
    interval: info.interval ?? '',
    meta: (info.meta ?? {}) as unknown as FMD.Music.MusicInfo['meta'],
  } as FMD.Music.MusicInfo
}

const ensureUserLists = async(): Promise<FMD.DBService.UserListInfo[]> => {
  if (!userLists) {
    const lists = await getRepositories().playlists.listUserLists()
    userLists = lists.map(list => ({
      id: list.id,
      name: list.name,
      source: (list.source ?? undefined) as FMD.OnlineSource | undefined,
      sourceListId: list.sourceListId ?? undefined,
      locationUpdateTime: list.locationUpdateTime ?? null,
      position: list.position,
    }))
    rawPoss.clear()
    for (const list of userLists ?? []) rawPoss.set(list.id, list.position)
  }
  return userLists!
}

const saveUserLists = async(): Promise<void> => {
  if (!userLists) return
  await getRepositories().playlists.saveUserLists(userLists, true)
}

/**
 * 获取所有用户列表
 * @returns
 */
export const getAllUserList = async(): Promise<FMD.List.UserListInfo[]> => {
  const lists = await ensureUserLists()
  return lists.map(list => {
    const { position: _position, ...newList } = list
    return newList
  })
}

/**
 * 批量创建列表
 * @param position 列表位置
 * @param lists 列表信息
 */
export const createUserLists = async(position: number, lists: FMD.List.UserListInfo[]): Promise<void> => {
  const current = await ensureUserLists()
  const next = [...current]
  const insertAt = position < 0 || position >= next.length ? next.length : position
  const created = lists.map((list, index) => ({
    ...list,
    position: insertAt + index,
  })) as FMD.DBService.UserListInfo[]
  next.splice(insertAt, 0, ...created)
  next.forEach((list, index) => {
    list.position = index
  })
  userLists = next
  await saveUserLists()
}

/**
 * 批量删除列表
 * @param ids 列表ids
 */
export const removeUserLists = async(ids: string[]): Promise<void> => {
  await getRepositories().playlists.deleteUserLists(ids)
  if (userLists) {
    userLists = userLists.filter(list => !ids.includes(list.id))
    for (const id of ids) rawPoss.delete(id)
  }
  for (const id of ids) musicLists.delete(id)
}

/**
 * 批量更新列表信息
 * @param lists 列表信息
 */
export const updateUserLists = async(lists: FMD.List.UserListInfo[]): Promise<void> => {
  const current = await ensureUserLists()
  const map = new Map(lists.map(list => [list.id, list]))
  userLists = current.map(list => {
    const update = map.get(list.id)
    if (!update) return list
    return {
      ...list,
      name: update.name,
      source: update.source,
      sourceListId: update.sourceListId,
      locationUpdateTime: update.locationUpdateTime,
    }
  })
  await saveUserLists()
}

/**
 * 批量更新列表位置
 * @param position 列表位置
 * @param ids 列表ids
 */
export const updateUserListsPosition = async(position: number, ids: string[]): Promise<void> => {
  const current = await ensureUserLists()
  const picked: FMD.DBService.UserListInfo[] = []
  const rest: FMD.DBService.UserListInfo[] = []
  for (const list of current) {
    if (ids.includes(list.id)) picked.push({ ...list, locationUpdateTime: Date.now() })
    else rest.push(list)
  }
  const insertAt = Math.min(rest.length, position)
  rest.splice(insertAt, 0, ...picked)
  rest.forEach((list, index) => {
    list.position = index
  })
  userLists = rest
  await saveUserLists()
}

/**
 * 根据列表ID获取列表内歌曲
 * @param listId 列表ID
 * @returns 列表内歌曲
 */
export const getListMusics = async(listId: string): Promise<FMD.Music.MusicInfo[]> => {
  let targetList = musicLists.get(listId)
  if (targetList == null) {
    const items = await getRepositories().playlists.listMusicInfos<MusicInfoLike>(listId)
    targetList = items.map(toMusicInfo)
    musicLists.set(listId, targetList)
  }
  return targetList
}

const persistList = async(listId: string, list: FMD.Music.MusicInfo[]): Promise<void> => {
  const repo = getRepositories().playlists
  await repo.clearItems(listId)
  await repo.addMusicItems(listId, list.map((info, index) => ({
    musicInfo: toMusicInfoLike(info),
    position: index,
  })))
}

/**
 * 覆盖列表内的歌曲
 * @param listId 列表id
 * @param musicInfos 歌曲列表
 */
export const musicOverwrite = async(listId: string, musicInfos: FMD.Music.MusicInfo[]): Promise<void> => {
  await persistList(listId, musicInfos)
  const targetList = await getListMusics(listId)
  targetList.splice(0, targetList.length)
  arrPush(targetList, musicInfos)
}

/**
 * 批量添加歌曲
 * @param listId 列表id
 * @param musicInfos 添加的歌曲信息
 * @param addMusicLocationType 添加在到列表的位置
 */
export const musicsAdd = async(listId: string, musicInfos: FMD.Music.MusicInfo[], addMusicLocationType: FMD.AddMusicLocationType): Promise<void> => {
  const targetList = await getListMusics(listId)
  const set = new Set<string>()
  for (const item of targetList) set.add(item.id)
  musicInfos = musicInfos.filter(item => {
    if (set.has(item.id)) return false
    set.add(item.id)
    return true
  })
  if (!musicInfos.length) return

  let nextList: FMD.Music.MusicInfo[]
  if (addMusicLocationType == 'top') {
    nextList = [...musicInfos, ...targetList]
    await getRepositories().playlists.addMusicItems(listId, musicInfos.map((info, index) => ({
      musicInfo: toMusicInfoLike(info),
      position: index,
    })))
    await getRepositories().playlists.setItemPositions(listId, nextList.map(info => info.id))
  } else {
    nextList = [...targetList, ...musicInfos]
    const offset = targetList.length
    await getRepositories().playlists.addMusicItems(listId, musicInfos.map((info, index) => ({
      musicInfo: toMusicInfoLike(info),
      position: offset + index,
    })))
  }
  targetList.splice(0, targetList.length, ...nextList)
}

/**
 * 批量删除歌曲
 * @param listId 列表Id
 * @param ids 要删除歌曲的id
 */
export const musicsRemove = async(listId: string, ids: string[]): Promise<void> => {
  const targetList = await getListMusics(listId)
  if (!targetList.length) return
  await getRepositories().playlists.removeItems(listId, ids)
  const idsSet = new Set<string>(ids)
  musicLists.set(listId, targetList.filter(mInfo => !idsSet.has(mInfo.id)))
}

/**
 * 批量移动歌曲
 * @param fromId 源列表id
 * @param toId 目标列表id
 * @param musicInfos 添加的歌曲信息
 * @param addMusicLocationType 添加在到列表的位置
 */
export const musicsMove = async(fromId: string, toId: string, musicInfos: FMD.Music.MusicInfo[], addMusicLocationType: FMD.AddMusicLocationType): Promise<void> => {
  const fromList = await getListMusics(fromId)
  const toList = await getListMusics(toId)

  const ids = musicInfos.map(musicInfo => musicInfo.id)

  const listSet = new Set<string>()
  for (const item of toList) listSet.add(item.id)
  musicInfos = musicInfos.filter(item => {
    if (listSet.has(item.id)) return false
    listSet.add(item.id)
    return true
  })

  await getRepositories().playlists.removeItems(fromId, ids)
  const idSet = new Set<string>(ids)
  const nextFromList = fromList.filter(info => !idSet.has(info.id))
  musicLists.set(fromId, nextFromList)

  if (musicInfos.length) {
    const nextToList = addMusicLocationType == 'top'
      ? [...musicInfos, ...toList]
      : [...toList, ...musicInfos]
    const offset = addMusicLocationType == 'top' ? 0 : toList.length
    await getRepositories().playlists.addMusicItems(toId, musicInfos.map((info, index) => ({
      musicInfo: toMusicInfoLike(info),
      position: offset + index,
    })))
    if (addMusicLocationType == 'top') {
      await getRepositories().playlists.setItemPositions(toId, nextToList.map(info => info.id))
    }
    toList.splice(0, toList.length, ...nextToList)
  }
}

/**
 * 批量更新歌曲信息
 * @param musicInfos 歌曲&列表信息
 */
export const musicsUpdate = async(musicInfos: FMD.List.ListActionMusicUpdate): Promise<void> => {
  for (const { id, musicInfo } of musicInfos) {
    await getRepositories().tracks.upsertMusicInfo(toMusicInfoLike(musicInfo))
    const targetList = musicLists.get(id)
    if (targetList == null) continue
    const targetMusic = targetList.find(item => item.id == musicInfo.id)
    if (!targetMusic) continue
    targetMusic.name = musicInfo.name
    targetMusic.singer = musicInfo.singer
    targetMusic.source = musicInfo.source
    targetMusic.interval = musicInfo.interval
    targetMusic.meta = musicInfo.meta
  }
}

/**
 * 清空列表内的歌曲
 * @param listId 列表Id
 */
export const musicsClear = async(ids: string[]): Promise<void> => {
  for (const id of ids) {
    await getRepositories().playlists.clearItems(id)
    const targetList = musicLists.get(id)
    if (!targetList) continue
    targetList.splice(0, targetList.length)
  }
}

/**
 * 批量更新歌曲位置
 * @param listId 列表id
 * @param position 新位置
 * @param ids 要更新位置的歌曲id
 */
export const musicsPositionUpdate = async(listId: string, position: number, ids: string[]): Promise<void> => {
  const targetList = await getListMusics(listId)
  if (!targetList.length) return

  let newTargetList = [...targetList]

  const infos: FMD.Music.MusicInfo[] = []
  const map = new Map<string, FMD.Music.MusicInfo>()
  for (const item of newTargetList) map.set(item.id, item)
  for (const id of ids) {
    const info = map.get(id)
    if (info) infos.push(info)
    map.delete(id)
  }
  newTargetList = newTargetList.filter(mInfo => map.has(mInfo.id))
  arrPushByPosition(newTargetList, infos, Math.min(position, newTargetList.length))

  await getRepositories().playlists.setItemPositions(listId, newTargetList.map(info => info.id))
  musicLists.set(listId, newTargetList)
}

/**
 * 覆盖所有列表数据
 * @param myListData 完整列表数据
 */
export const listDataOverwrite = async(myListData: MakeOptional<FMD.List.ListDataFull, 'tempList'>): Promise<void> => {
  const listData: FMD.List.ListDataFull = {
    ...myListData,
    tempList: myListData.tempList ?? await getListMusics(LIST_IDS.TEMP),
  }

  const dbLists = listData.userList.map(({ list, ...listInfo }, index) => ({
    ...listInfo,
    position: index,
  })) as FMD.DBService.UserListInfo[]
  await getRepositories().playlists.saveUserLists(dbLists, true)

  await persistList(LIST_IDS.DEFAULT, listData.defaultList)
  await persistList(LIST_IDS.LOVE, listData.loveList)
  await persistList(LIST_IDS.TEMP, listData.tempList)
  for (const { list, ...listInfo } of listData.userList) {
    await persistList(listInfo.id, list)
  }

  userLists = dbLists
  rawPoss.clear()
  for (const list of userLists) rawPoss.set(list.id, list.position)
  musicLists.clear()
  musicLists.set(LIST_IDS.DEFAULT, listData.defaultList)
  musicLists.set(LIST_IDS.LOVE, listData.loveList)
  musicLists.set(LIST_IDS.TEMP, listData.tempList)
  for (const list of listData.userList) musicLists.set(list.id, list.list)
}

/**
 * 检查音乐是否存在列表中
 * @param listId 列表id
 * @param musicInfoId 音乐id
 * @returns
 */
export const checkListExistMusic = async(listId: string, musicInfoId: string): Promise<boolean> => {
  return await getRepositories().playlists.hasItem(listId, musicInfoId)
}

/**
 * 获取所有存在该音乐的列表id
 * @param musicInfoId 音乐id
 * @returns
 */
export const getMusicExistListIds = async(musicInfoId: string): Promise<string[]> => {
  return await getRepositories().playlists.listsContaining(musicInfoId)
}
