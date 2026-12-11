import { qualityList } from '@renderer/store'
import { assertApiSupport } from '@renderer/store/utils'
import musicSdk from '@renderer/utils/musicSdk'
import { hasUsableMusicSource } from '@renderer/core/apiSource'
import {
  // getOtherSource as getOtherSourceFromStore,
  // saveOtherSource as saveOtherSourceFromStore,
  getMusicUrl as getStoreMusicUrl,
  getPlayerLyric as getStoreLyric,
} from '@renderer/utils/ipc'
import { appSetting } from '@renderer/store/setting'
import { langS2T, toNewMusicInfo, toOldMusicInfo } from '@renderer/utils'
import { requestMsg } from '@renderer/utils/message'
import { apis } from '@renderer/utils/musicSdk/api-source'


const getOtherSourcePromises = new Map()
const otherSourceCache = new Map<FMD.Music.MusicInfo | FMD.Download.ListItem, FMD.Music.MusicInfoOnline[]>()
export const existTimeExp = /\[\d{1,2}:.*\d{1,4}\]/

export const getOtherSource = async(musicInfo: FMD.Music.MusicInfo | FMD.Download.ListItem, isRefresh = false): Promise<FMD.Music.MusicInfoOnline[]> => {
  // if (!isRefresh && musicInfo.id) {
  //   const cachedInfo = await getOtherSourceFromStore(musicInfo.id)
  //   if (cachedInfo.length) return cachedInfo
  // }
  if (otherSourceCache.has(musicInfo)) return otherSourceCache.get(musicInfo)!
  let key: string
  let searchMusicInfo: {
    name: string
    singer: string
    source: string
    albumName: string
    interval: string
  }
  if ('progress' in musicInfo) {
    key = `local_${musicInfo.id}`
    searchMusicInfo = {
      name: musicInfo.metadata.musicInfo.name,
      singer: musicInfo.metadata.musicInfo.singer,
      source: musicInfo.metadata.musicInfo.source,
      albumName: musicInfo.metadata.musicInfo.meta.albumName,
      interval: musicInfo.metadata.musicInfo.interval ?? '',
    }
  } else {
    key = `${musicInfo.source}_${musicInfo.id}`
    searchMusicInfo = {
      name: musicInfo.name,
      singer: musicInfo.singer,
      source: musicInfo.source,
      albumName: musicInfo.meta.albumName,
      interval: musicInfo.interval ?? '',
    }
  }
  if (getOtherSourcePromises.has(key)) return getOtherSourcePromises.get(key)

  const promise = new Promise<FMD.Music.MusicInfoOnline[]>((resolve, reject) => {
    let timeout: null | NodeJS.Timeout = setTimeout(() => {
      timeout = null
      reject(new Error('find music timeout'))
    }, 15_000)
    musicSdk.findMusic(searchMusicInfo).then((otherSource) => {
      if (otherSourceCache.size > 10) otherSourceCache.clear()
      const source = otherSource.map(toNewMusicInfo) as FMD.Music.MusicInfoOnline[]
      otherSourceCache.set(musicInfo, source)
      resolve(source)
    }).catch(reject).finally(() => {
      if (timeout) clearTimeout(timeout)
    })
  }).then((otherSource) => {
    // if (otherSource.length) void saveOtherSourceFromStore(musicInfo.id, otherSource)
    return otherSource
  }).finally(() => {
    if (getOtherSourcePromises.has(key)) getOtherSourcePromises.delete(key)
  })
  getOtherSourcePromises.set(key, promise)
  return promise
}


export const buildLyricInfo = async(lyricInfo: MakeOptional<FMD.Player.LyricInfo, 'rawlrcInfo'>): Promise<FMD.Player.LyricInfo> => {
  if (!appSetting['player.isS2t']) {
    // @ts-expect-error
    if (lyricInfo.rawlrcInfo) return lyricInfo
    return { ...lyricInfo, rawlrcInfo: { ...lyricInfo } }
  }

  if (appSetting['player.isS2t']) {
    const tasks = [
      lyricInfo.lyric ? langS2T(lyricInfo.lyric) : Promise.resolve(''),
      lyricInfo.tlyric ? langS2T(lyricInfo.tlyric) : Promise.resolve(''),
      lyricInfo.rlyric ? langS2T(lyricInfo.rlyric) : Promise.resolve(''),
      lyricInfo.fmdlyric ? langS2T(lyricInfo.fmdlyric) : Promise.resolve(''),
    ]
    if (lyricInfo.rawlrcInfo) {
      tasks.push(lyricInfo.lyric ? langS2T(lyricInfo.lyric) : Promise.resolve(''))
      tasks.push(lyricInfo.tlyric ? langS2T(lyricInfo.tlyric) : Promise.resolve(''))
      tasks.push(lyricInfo.rlyric ? langS2T(lyricInfo.rlyric) : Promise.resolve(''))
      tasks.push(lyricInfo.fmdlyric ? langS2T(lyricInfo.fmdlyric) : Promise.resolve(''))
    }
    return Promise.all(tasks).then(([lyric = '', tlyric = '', rlyric = '', fmdlyric = '', lyric_raw = '', tlyric_raw = '', rlyric_raw = '', fmdlyric_raw = '']) => {
      const rawlrcInfo = lyric_raw ? {
        lyric: lyric_raw,
        tlyric: tlyric_raw,
        rlyric: rlyric_raw,
        fmdlyric: fmdlyric_raw,
      } : {
        lyric,
        tlyric,
        rlyric,
        fmdlyric,
      }
      return {
        lyric,
        tlyric,
        rlyric,
        fmdlyric,
        rawlrcInfo,
      }
    })
  }

  // @ts-expect-error
  return lyricInfo.rawlrcInfo ? lyricInfo : { ...lyricInfo, rawlrcInfo: { ...lyricInfo } }
}

export const getCachedLyricInfo = async(musicInfo: FMD.Music.MusicInfo): Promise<FMD.Player.LyricInfo | null> => {
  let lrcInfo = await getStoreLyric(musicInfo)
  // lrcInfo = {} as unknown as FMD.Player.LyricInfo
  if (existTimeExp.test(lrcInfo.lyric)) {
    if (lrcInfo.tlyric != null) {
      // if (musicInfo.lrc.startsWith('\ufeff[id:$00000000]')) {
      //   let str = musicInfo.lrc.replace('\ufeff[id:$00000000]\n', '')
      //   commit('setLrc', { musicInfo, lyric: str, tlyric: musicInfo.tlrc, fmdlyric: musicInfo.tlrc })
      // } else if (musicInfo.lrc.startsWith('[id:$00000000]')) {
      //   let str = musicInfo.lrc.replace('[id:$00000000]\n', '')
      //   commit('setLrc', { musicInfo, lyric: str, tlyric: musicInfo.tlrc, fmdlyric: musicInfo.tlrc })
      // }

      if (lrcInfo.fmdlyric == null) {
        switch (musicInfo.source) { // 以下源支持fmdlyric 重新获取
          case 'kg':
          case 'kw':
          case 'mg':
          case 'wy':
          case 'tx':
            break
          default:
            return lrcInfo
        }
      } else if (lrcInfo.rlyric == null) {
        // 以下源支持 rlyric 重新获取
        if (!['wy', 'kg', 'tx'].includes(musicInfo.source)) return lrcInfo
      } else return lrcInfo
    }
    if (musicInfo.source == 'local') return lrcInfo
  }
  return null
}

interface CancelableRequest<T> {
  promise: Promise<T>
  cancelHttp?: () => void
}

/**
 * 把 AbortSignal 绑定到旧 SDK 的请求对象上。
 * 旧 SDK 只返回 cancelHttp，不认识 signal，必须由调用方在取消时主动中止底层请求。
 */
const bindRequestSignal = <T>(requestObj: CancelableRequest<T>, signal?: AbortSignal): Promise<T> => {
  if (!signal) return requestObj.promise
  if (signal.aborted) {
    requestObj.cancelHttp?.()
    return Promise.reject(new Error(requestMsg.cancelRequest))
  }
  const onAbort = (): void => { requestObj.cancelHttp?.() }
  signal.addEventListener('abort', onAbort, { once: true })
  return requestObj.promise.finally(() => {
    signal.removeEventListener('abort', onAbort)
  })
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new Error(requestMsg.cancelRequest)
}

const isCanceledError = (error: unknown, signal?: AbortSignal): boolean => {
  return signal?.aborted === true || (error instanceof Error && error.message == requestMsg.cancelRequest)
}

export const getOnlineOtherSourceMusicUrlByLocal = async(musicInfo: FMD.Music.MusicInfoLocal, isRefresh: boolean, signal?: AbortSignal): Promise<{
  url: string
  quality: FMD.Quality
  isFromCache: boolean
}> => {
  if (!await window.fmdRuntime.apiInitPromise[0]) throw new Error('source init failed')

  const quality = '128k'

  const cachedUrl = await getStoreMusicUrl(musicInfo, quality)
  if (cachedUrl && !isRefresh) return { url: cachedUrl, quality, isFromCache: true }
  throwIfAborted(signal)

  let reqPromise
  try {
    reqPromise = bindRequestSignal<{ url: string }>(apis('local').getMusicUrl(toOldMusicInfo(musicInfo), null), signal)
  } catch (err) {
    reqPromise = Promise.reject(err)
  }

  return reqPromise.then(({ url }: { url: string }) => {
    return { url, quality, isFromCache: false }
  })
}

export const getOnlineOtherSourceLyricByLocal = async(musicInfo: FMD.Music.MusicInfoLocal, isRefresh: boolean): Promise<{
  lyricInfo: FMD.Music.LyricInfo
  isFromCache: boolean
}> => {
  if (!await window.fmdRuntime.apiInitPromise[0]) throw new Error('source init failed')

  const lyricInfo = await getCachedLyricInfo(musicInfo)
  if (lyricInfo && !isRefresh) return { lyricInfo, isFromCache: true }

  let reqPromise
  try {
    reqPromise = apis('local').getLyric(toOldMusicInfo(musicInfo)).promise
  } catch (err) {
    reqPromise = Promise.reject(err)
  }

  return reqPromise.then((lyricInfo: FMD.Music.LyricInfo) => {
    return { lyricInfo, isFromCache: false }
  })
}

export const getOnlineOtherSourcePicByLocal = async(musicInfo: FMD.Music.MusicInfoLocal): Promise<{
  url: string
}> => {
  if (!await window.fmdRuntime.apiInitPromise[0]) throw new Error('source init failed')

  let reqPromise
  try {
    reqPromise = apis('local').getPic(toOldMusicInfo(musicInfo)).promise
  } catch (err) {
    reqPromise = Promise.reject(err)
  }

  return reqPromise.then((url: string) => {
    return { url }
  })
}

export const TRY_QUALITYS_LIST = ['flac24bit', 'flac', '320k'] as const
type TryQualityType = typeof TRY_QUALITYS_LIST[number]
export const getPlayQuality = (highQuality: FMD.Quality, musicInfo: FMD.Music.MusicInfoOnline): FMD.Quality => {
  let type: FMD.Quality = '128k'
  if (TRY_QUALITYS_LIST.includes(highQuality as TryQualityType)) {
    let list = qualityList.value[musicInfo.source]

    let t = TRY_QUALITYS_LIST
      .slice(TRY_QUALITYS_LIST.indexOf(highQuality as TryQualityType))
      .find(q => musicInfo.meta._qualitys[q] && list?.includes(q))

    if (t) type = t
  }
  return type
}

const QUALITY_FALLBACK_LADDER: FMD.Quality[] = ['flac24bit', 'flac', '320k', '128k']

/**
 * 当前音质播放失败时，返回下一个可用的更低音质。
 * 已经是 128k 或曲目没有更低音质时返回 null。
 */
export const getFallbackQuality = (musicInfo: FMD.Music.MusicInfoOnline, current: FMD.Quality): FMD.Quality | null => {
  const start = QUALITY_FALLBACK_LADDER.indexOf(current)
  if (start < 0) return null
  for (let index = start + 1; index < QUALITY_FALLBACK_LADDER.length; index++) {
    const quality = QUALITY_FALLBACK_LADDER[index]
    if (quality && musicInfo.meta._qualitys[quality]) return quality
  }
  return null
}

export const getOnlineOtherSourceMusicUrl = async({ musicInfos, quality, onToggleSource, isRefresh, retryedSource = [], signal }: {
  musicInfos: FMD.Music.MusicInfoOnline[]
  quality?: FMD.Quality
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  isRefresh: boolean
  retryedSource?: FMD.OnlineSource[]
  signal?: AbortSignal
}): Promise<{
  url: string
  musicInfo: FMD.Music.MusicInfoOnline
  quality: FMD.Quality
  isFromCache: boolean
}> => {
  if (!hasUsableMusicSource()) throw new Error(window.i18n.t('source__empty_hint'))
  throwIfAborted(signal)
  if (!await window.fmdRuntime.apiInitPromise[0]) throw new Error('source init failed')

  let musicInfo: FMD.Music.MusicInfoOnline | null = null
  let itemQuality: FMD.Quality | null = null
   
  while (musicInfo = (musicInfos.shift()!)) {
    if (retryedSource.includes(musicInfo.source)) continue
    retryedSource.push(musicInfo.source)
    if (!assertApiSupport(musicInfo.source)) continue
    itemQuality = quality ?? getPlayQuality(appSetting['player.playQuality'], musicInfo)
    if (!musicInfo.meta._qualitys[itemQuality]) continue

    onToggleSource(musicInfo)
    break
  }
  if (!musicInfo || !itemQuality) throw new Error(window.i18n.t('toggle_source_failed'))

  const cachedUrl = await getStoreMusicUrl(musicInfo, itemQuality)
  if (cachedUrl && !isRefresh) return { url: cachedUrl, musicInfo, quality: itemQuality, isFromCache: true }
  throwIfAborted(signal)

  let reqPromise
  try {
    reqPromise = bindRequestSignal<{ url: string, type: FMD.Quality }>(musicSdk[musicInfo.source].getMusicUrl(toOldMusicInfo(musicInfo), itemQuality), signal)
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
  // retryedSource.includes(musicInfo.source)
   
  return reqPromise.then(({ url, type }: { url: string, type: FMD.Quality }) => {
    return { musicInfo, url, quality: type, isFromCache: false }
     
  }).catch((err: unknown) => {
    if (isCanceledError(err, signal)) throw err
    if (err instanceof Error && err.message == requestMsg.tooManyRequests) throw err
    return getOnlineOtherSourceMusicUrl({ musicInfos, quality, onToggleSource, isRefresh, retryedSource, signal })
  })
}

/**
 * 获取在线音乐URL
 */
export const handleGetOnlineMusicUrl = async({ musicInfo, quality, onToggleSource, isRefresh, allowToggleSource, signal }: {
  musicInfo: FMD.Music.MusicInfoOnline
  quality?: FMD.Quality
  isRefresh: boolean
  allowToggleSource: boolean
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  signal?: AbortSignal
}): Promise<{
  url: string
  musicInfo: FMD.Music.MusicInfoOnline
  quality: FMD.Quality
  isFromCache: boolean
}> => {
  if (!hasUsableMusicSource()) throw new Error(window.i18n.t('source__empty_hint'))
  throwIfAborted(signal)
  if (!await window.fmdRuntime.apiInitPromise[0]) throw new Error('source init failed')
  // console.log(musicInfo.source)
  const targetQuality = quality ?? getPlayQuality(appSetting['player.playQuality'], musicInfo)

  let reqPromise
  try {
    reqPromise = bindRequestSignal<{ url: string, type: FMD.Quality }>(musicSdk[musicInfo.source].getMusicUrl(toOldMusicInfo(musicInfo), targetQuality), signal)
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
  return reqPromise.then(({ url, type }: { url: string, type: FMD.Quality }) => {
    return { musicInfo, url, quality: type, isFromCache: false }
  }).catch(async(err: unknown) => {
    if (isCanceledError(err, signal)) throw err
    if (!allowToggleSource || (err instanceof Error && err.message == requestMsg.tooManyRequests)) throw err
    onToggleSource()
     
    return getOtherSource(musicInfo).then(otherSource => {
      if (otherSource.length) {
        return getOnlineOtherSourceMusicUrl({
          musicInfos: [...otherSource],
          onToggleSource,
          quality,
          isRefresh,
          retryedSource: [musicInfo.source],
          signal,
        })
      }
      throw err
    })
  })
}


export const getOnlineOtherSourcePicUrl = async({ musicInfos, onToggleSource, isRefresh, retryedSource = [] }: {
  musicInfos: FMD.Music.MusicInfoOnline[]
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  isRefresh: boolean
  retryedSource?: FMD.OnlineSource[]
}): Promise<{
  url: string
  musicInfo: FMD.Music.MusicInfoOnline
  isFromCache: boolean
}> => {
  let musicInfo: FMD.Music.MusicInfoOnline | null = null
   
  while (musicInfo = (musicInfos.shift()!)) {
    if (retryedSource.includes(musicInfo.source)) continue
    retryedSource.push(musicInfo.source)
    // if (!assertApiSupport(musicInfo.source)) continue
    onToggleSource(musicInfo)
    break
  }
  if (!musicInfo) throw new Error(window.i18n.t('toggle_source_failed'))

  if (musicInfo.meta.picUrl && !isRefresh) return { musicInfo, url: musicInfo.meta.picUrl, isFromCache: true }

  let reqPromise
  try {
    reqPromise = musicSdk[musicInfo.source].getPic(toOldMusicInfo(musicInfo))
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
  // retryedSource.includes(musicInfo.source)
  return reqPromise.then((url: string) => {
    return { musicInfo, url, isFromCache: false }
     
  }).catch((err: unknown) => {
    return getOnlineOtherSourcePicUrl({ musicInfos, onToggleSource, isRefresh, retryedSource })
  })
}

/**
 * 获取在线歌曲封面
 */
export const handleGetOnlinePicUrl = async({ musicInfo, isRefresh, onToggleSource, allowToggleSource }: {
  musicInfo: FMD.Music.MusicInfoOnline
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  isRefresh: boolean
  allowToggleSource: boolean
}): Promise<{
  url: string
  musicInfo: FMD.Music.MusicInfoOnline
  isFromCache: boolean
}> => {
  // console.log(musicInfo.source)
  let reqPromise
  try {
    reqPromise = musicSdk[musicInfo.source].getPic(toOldMusicInfo(musicInfo))
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
  return reqPromise.then((url: string) => {
    return { musicInfo, url, isFromCache: false }
  }).catch(async(err: unknown) => {
    if (!allowToggleSource) throw err
    onToggleSource()
     
    return getOtherSource(musicInfo).then(otherSource => {
      if (otherSource.length) {
        return getOnlineOtherSourcePicUrl({
          musicInfos: [...otherSource],
          onToggleSource,
          isRefresh,
          retryedSource: [musicInfo.source],
        })
      }
      throw err
    })
  })
}


export const getOnlineOtherSourceLyricInfo = async({ musicInfos, onToggleSource, isRefresh, retryedSource = [] }: {
  musicInfos: FMD.Music.MusicInfoOnline[]
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  isRefresh: boolean
  retryedSource?: FMD.OnlineSource[]
}): Promise<{
  lyricInfo: FMD.Music.LyricInfo | FMD.Player.LyricInfo
  musicInfo: FMD.Music.MusicInfoOnline
  isFromCache: boolean
}> => {
  let musicInfo: FMD.Music.MusicInfoOnline | null = null
   
  while (musicInfo = (musicInfos.shift()!)) {
    if (retryedSource.includes(musicInfo.source)) continue
    retryedSource.push(musicInfo.source)
    // if (!assertApiSupport(musicInfo.source)) continue
    onToggleSource(musicInfo)
    break
  }
  if (!musicInfo) throw new Error(window.i18n.t('toggle_source_failed'))

  if (!isRefresh) {
    const lyricInfo = await getCachedLyricInfo(musicInfo)
    if (lyricInfo) return { musicInfo, lyricInfo, isFromCache: true }
  }

  let reqPromise
  try {
    reqPromise = (musicSdk[musicInfo.source].getLyric(toOldMusicInfo(musicInfo)) as unknown as { promise: Promise<FMD.Music.LyricInfo> }).promise
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
  // retryedSource.includes(musicInfo.source)
   
  return reqPromise.then((lyricInfo: FMD.Music.LyricInfo) => {
    return existTimeExp.test(lyricInfo.lyric) ? {
      lyricInfo,
      musicInfo,
      isFromCache: false,
    } : Promise.reject(new Error('failed'))
     
  }).catch((err) => {
    return getOnlineOtherSourceLyricInfo({ musicInfos, onToggleSource, isRefresh, retryedSource })
  })
}

/**
 * 获取在线歌词信息
 */
export const handleGetOnlineLyricInfo = async({ musicInfo, onToggleSource, isRefresh, allowToggleSource }: {
  musicInfo: FMD.Music.MusicInfoOnline
  onToggleSource: (musicInfo?: FMD.Music.MusicInfoOnline) => void
  isRefresh: boolean
  allowToggleSource: boolean
}): Promise<{
  musicInfo: FMD.Music.MusicInfoOnline
  lyricInfo: FMD.Music.LyricInfo | FMD.Player.LyricInfo
  isFromCache: boolean
}> => {
  // console.log(musicInfo.source)
  let reqPromise
  try {
    reqPromise = (musicSdk[musicInfo.source].getLyric(toOldMusicInfo(musicInfo)) as unknown as { promise: Promise<FMD.Music.LyricInfo> }).promise
  } catch (err) {
    reqPromise = Promise.reject(err)
  }
   
  return reqPromise.then((lyricInfo: FMD.Music.LyricInfo) => {
    return existTimeExp.test(lyricInfo.lyric) ? {
      musicInfo,
      lyricInfo,
      isFromCache: false,
    } : Promise.reject(new Error('failed'))
  }).catch(async(err) => {
    if (!allowToggleSource) throw err

    onToggleSource()
     
    return getOtherSource(musicInfo).then(otherSource => {
      if (otherSource.length) {
        return getOnlineOtherSourceLyricInfo({
          musicInfos: [...otherSource],
          onToggleSource,
          isRefresh,
          retryedSource: [musicInfo.source],
        })
      }
      throw err
    })
  })
}
