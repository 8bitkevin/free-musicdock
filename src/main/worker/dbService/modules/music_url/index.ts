import { getRepositories } from '../../v3'

// 旧版缓存只按歌曲 id 存取，没有 provider/quality/过期时间；
// 迁移到 v3 后统一使用固定 provider/quality，并按 TTL 过期。
const LEGACY_PROVIDER = 'legacy'
const LEGACY_QUALITY = 'default'
// 音乐平台返回的播放地址带签名，过期后会返回 410，不能永久缓存。
const LEGACY_URL_TTL_MS = 60 * 60 * 1000

/**
 * 获取歌曲url
 * @param id 歌曲id
 * @returns 歌曲url
 */
export const getMusicUrl = async(id: string): Promise<string | null> => {
  const row = await getRepositories().cache.getStream(id, LEGACY_PROVIDER, LEGACY_QUALITY)
  const now = Date.now()
  // 早期版本写入的是 Number.MAX_SAFE_INTEGER（永久缓存），这类地址可能已失效，直接视为过期
  if (!row || row.expiresAt <= now || row.expiresAt - now > LEGACY_URL_TTL_MS) return null
  return row.url
}

/**
 * 保存歌曲url
 * @param urlInfos url信息
 */
export const musicUrlSave = async(urlInfos: FMD.Music.MusicUrlInfo[]): Promise<void> => {
  const cache = getRepositories().cache
  const expiresAt = Date.now() + LEGACY_URL_TTL_MS
  for (const { id, url } of urlInfos) {
    await cache.setStream({
      trackId: id,
      providerId: LEGACY_PROVIDER,
      quality: LEGACY_QUALITY,
      url,
      expiresAt,
    })
  }
}

/**
 * 删除歌曲url
 * @param ids 歌曲id
 */
export const musicUrlRemove = async(ids: string[]): Promise<void> => {
  await getRepositories().cache.removeStreams(ids)
}

/**
 * 清空歌曲url
 */
export const musicUrlClear = async(): Promise<void> => {
  await getRepositories().cache.clearStreams()
}

/**
 * 统计歌曲url数量
 */
export const musicUrlCount = async(): Promise<number> => {
  return await getRepositories().cache.countStreams()
}
