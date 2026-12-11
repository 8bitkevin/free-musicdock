// 下载任务工具：由渲染层 worker 迁移到 Main。
// 原实现见 src/renderer/worker/download/utils.ts。

import { DOWNLOAD_STATUS, QUALITYS } from '@common/constants'
import { filterFileName } from '@common/utils/common'
import { saveStrToFile } from '@common/utils/nodejs'
import { clipFileNameLength, clipNameLength, formatMusicName } from '@common/utils/tools'
import { buildLyrics } from './lrcTool'

/**
 * 保存歌词文件
 */
export const saveLrc = async(lrcData: FMD.Music.LyricInfo, info: {
  filePath: string
  format: 'gbk' | 'utf8'
  downloadFmdlrc: boolean
  downloadTlrc: boolean
  downloadRlrc: boolean
}) => {
  const iconv = (await import('iconv-lite')).default
  const lrc = buildLyrics(lrcData, info.downloadFmdlrc, info.downloadTlrc, info.downloadRlrc)
  await saveStrToFile(info.filePath, iconv.encode(lrc, info.format, { addBOM: true }))
}

export const getExt = (type: string): FMD.Download.FileExt => {
  switch (type) {
    case 'ape':
      return 'ape'
    case 'flac':
    case 'flac24bit':
      return 'flac'
    case 'wav':
      return 'wav'
    case '128k':
    case '192k':
    case '320k':
    default:
      return 'mp3'
  }
}

/**
 * 获取音乐音质
 */
export const getMusicType = (musicInfo: FMD.Music.MusicInfoOnline, type: FMD.Quality, qualityList: FMD.QualityList): FMD.Quality => {
  const list = qualityList[musicInfo.source]
  if (!list) return '128k'
  if (!list.includes(type)) {
    const lastType = list[list.length - 1]
    if (lastType != null) type = lastType
  }
  const rangeType = QUALITYS.slice(QUALITYS.indexOf(type))
  for (const type of rangeType) {
    if (musicInfo.meta._qualitys[type]) return type
  }
  return '128k'
}

export const createDownloadInfo = (musicInfo: FMD.Music.MusicInfoOnline, type: FMD.Quality, fileName: string, qualityList: FMD.QualityList, listId?: string) => {
  type = getMusicType(musicInfo, type, qualityList)
  const ext = getExt(type)
  const key = `${musicInfo.id}_${type}_${ext}`
  const downloadInfo: FMD.Download.ListItem = {
    id: key,
    isComplate: false,
    status: DOWNLOAD_STATUS.WAITING,
    statusText: '待下载',
    downloaded: 0,
    total: 0,
    progress: 0,
    speed: '',
    writeQueue: 0,
    metadata: {
      musicInfo,
      url: null,
      quality: type,
      ext,
      filePath: '',
      listId,
      fileName: filterFileName(`${clipFileNameLength(formatMusicName(fileName, musicInfo.name, clipNameLength(musicInfo.singer)))}.${ext}`),
    },
  }
  return downloadInfo
}
