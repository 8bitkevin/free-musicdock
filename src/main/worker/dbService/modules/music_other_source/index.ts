import { getRepositories } from '../../v3'

/**
 * 获取歌曲信息
 * @param id 歌曲id
 * @returns 歌词信息
 */
export const getMusicInfoOtherSource = async(id: string): Promise<FMD.Music.MusicInfoOnline[]> => {
  const list = await getRepositories().musicOtherSources.list(id)
  return list as unknown as FMD.Music.MusicInfoOnline[]
}

/**
 * 保存歌曲信息信息
 * @param id 歌曲id
 * @param musicInfos 歌词信息
 */
export const musicInfoOtherSourceAdd = async(id: string, musicInfos: FMD.Music.MusicInfoOnline[]): Promise<void> => {
  await getRepositories().musicOtherSources.replace(id, musicInfos.map(info => ({
    id: info.id,
    name: info.name,
    singer: info.singer,
    source: info.source,
    meta: info.meta,
  })))
}

/**
 * 删除歌曲信息信息
 * @param ids 歌曲id
 */
export const musicInfoOtherSourceRemove = async(ids: string[]): Promise<void> => {
  await getRepositories().musicOtherSources.remove(ids)
}

/**
 * 清空歌曲信息信息
 */
export const musicInfoOtherSourceClear = async(): Promise<void> => {
  await getRepositories().musicOtherSources.clear()
}


/**
 * 统计歌曲信息信息数量
 */
export const musicInfoOtherSourceCount = async(): Promise<number> => {
  return await getRepositories().musicOtherSources.count()
}
