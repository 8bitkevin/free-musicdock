import { getRepositories } from '../../v3'

// v3 的 lyric_cache 以 (track_id, provider_id) 为主键；
// 这里把 provider_id 复用为 raw / edited 两种歌词来源，payload 存 LyricInfo JSON。
const RAW = 'raw'
const EDITED = 'edited'

const parseLyric = (payload: string | null): FMD.Music.LyricInfo => {
  if (!payload) return { lyric: '' }
  try {
    const parsed = JSON.parse(payload) as Partial<FMD.Music.LyricInfo>
    return { ...parsed, lyric: parsed.lyric ?? '' }
  } catch {
    return { lyric: '' }
  }
}

const saveLyric = async(id: string, providerId: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await getRepositories().cache.setLyric({
    trackId: id,
    providerId,
    payload: JSON.stringify(lyricInfo),
  })
}

const getLyric = async(id: string, providerId: string): Promise<FMD.Music.LyricInfo> => {
  const row = await getRepositories().cache.getLyric(id, providerId)
  return parseLyric(row?.payload ?? null)
}

/**
 * 获取歌词
 * @param id 歌曲id
 * @returns 歌词信息
 */
export const getPlayerLyric = async(id: string): Promise<FMD.Player.LyricInfo> => {
  const [raw, edited] = await Promise.all([getLyric(id, RAW), getLyric(id, EDITED)])
  return edited.lyric ? {
    ...edited,
    rawlrcInfo: raw,
  } : {
    ...raw,
    rawlrcInfo: raw,
  }
}

/**
 * 获取原始歌词
 * @param id 歌曲id
 * @returns 歌词信息
 */
export const getRawLyric = (id: string): Promise<FMD.Music.LyricInfo> => {
  return getLyric(id, RAW)
}

/**
 * 保存原始歌词信息
 * @param id 歌曲id
 * @param lyricInfo 歌词信息
 */
export const rawLyricAdd = async(id: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await saveLyric(id, RAW, lyricInfo)
}

/**
 * 删除原始歌词信息
 * @param ids 歌曲id
 */
export const rawLyricRemove = async(ids: string[]): Promise<void> => {
  await getRepositories().cache.removeLyric(ids, RAW)
}

/**
 * 更新原始歌词信息
 * @param id 歌曲id
 * @param lyricInfo 歌词信息
 */
export const rawLyricUpdate = async(id: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await saveLyric(id, RAW, lyricInfo)
}

/**
 * 清空原始歌词信息
 */
export const rawLyricClear = async(): Promise<void> => {
  await getRepositories().cache.clearLyric(RAW)
}

/**
 * 统计原始歌词数量
 */
export const rawLyricCount = async(): Promise<number> => {
  return await getRepositories().cache.countLyric(RAW)
}


/**
 * 获取已编辑歌词
 * @param id 歌曲id
 * @returns 歌词信息
 */
export const getEditedLyric = (id: string): Promise<FMD.Music.LyricInfo> => {
  return getLyric(id, EDITED)
}

/**
 * 保存已编辑歌词信息
 * @param id 歌曲id
 * @param lyricInfo 歌词信息
 */
export const editedLyricAdd = async(id: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await saveLyric(id, EDITED, lyricInfo)
}

/**
 * 删除已编辑歌词信息
 * @param ids 歌曲id
 */
export const editedLyricRemove = async(ids: string[]): Promise<void> => {
  await getRepositories().cache.removeLyric(ids, EDITED)
}

/**
 * 更新已编辑歌词信息
 * @param id 歌曲id
 * @param lyricInfo 歌词信息
 */
export const editedLyricUpdate = async(id: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await saveLyric(id, EDITED, lyricInfo)
}

/**
 * 清空已编辑歌词信息
 */
export const editedLyricClear = async(): Promise<void> => {
  await getRepositories().cache.clearLyric(EDITED)
}

/**
 * 新增或更新已编辑歌词信息
 * @param id 歌曲id
 * @param lyricInfo 歌词信息
 */
export const editedLyricUpdateAddAndUpdate = async(id: string, lyricInfo: FMD.Music.LyricInfo): Promise<void> => {
  await saveLyric(id, EDITED, lyricInfo)
}

/**
 * 统计已编辑歌词数量
 */
export const editedLyricCount = async(): Promise<number> => {
  return await getRepositories().cache.countLyric(EDITED)
}
