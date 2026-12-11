import { getRepositories } from '../../v3'
import type { DownloadRecord } from '@root/infrastructure/sqlite/repositories/download'

let list: FMD.Download.ListItem[] | null = null

const parseMusicInfo = (payload: string): FMD.Music.MusicInfoOnline => {
  try {
    return JSON.parse(payload) as FMD.Music.MusicInfoOnline
  } catch {
    return { id: '', name: '', singer: '', source: 'local', interval: '', meta: {} } as unknown as FMD.Music.MusicInfoOnline
  }
}

const toRecord = (info: FMD.Download.ListItem, position: number): DownloadRecord => ({
  id: info.id,
  trackId: info.id,
  status: info.status,
  statusText: info.statusText,
  progress: info.progress,
  downloaded: info.downloaded,
  total: info.total,
  quality: info.metadata.quality,
  url: info.metadata.url ?? '',
  ext: info.metadata.ext,
  fileName: info.metadata.fileName,
  filePath: info.metadata.filePath,
  isComplete: info.isComplate,
  musicInfoJson: JSON.stringify(info.metadata.musicInfo),
  position,
})

const initDownloadList = async(): Promise<void> => {
  const rows = await getRepositories().downloads.list()
  list = rows.map(row => {
    const musicInfo = parseMusicInfo(row.music_info_json)
    return {
      id: row.id,
      isComplate: row.is_complete == 1,
      status: row.status,
      statusText: row.status_text,
      downloaded: row.downloaded,
      total: row.total,
      progress: row.total ? Math.round(row.downloaded / row.total * 100) : row.progress,
      speed: '',
      writeQueue: 0,
      metadata: {
        musicInfo,
        url: row.url,
        quality: row.quality,
        ext: row.ext,
        fileName: row.file_name,
        filePath: row.file_path,
      },
    } as FMD.Download.ListItem
  })
}

/**
 * 获取下载列表
 * @returns 下载列表
 */
export const getDownloadList = async(): Promise<FMD.Download.ListItem[]> => {
  if (!list) await initDownloadList()
  return list!
}

/**
 * 添加下载歌曲信息
 * @param downloadInfos url信息
 */
export const downloadInfoSave = async(downloadInfos: FMD.Download.ListItem[], addMusicLocationType: FMD.AddMusicLocationType): Promise<void> => {
  if (!list) await initDownloadList()
  const current = list!
  if (addMusicLocationType == 'top') {
    const newList = [...downloadInfos, ...current]
    await getRepositories().downloads.upsert(downloadInfos.map((info, index) => toRecord(info, index)))
    await getRepositories().downloads.setPositions(newList.map((info, index) => ({ id: info.id, position: index })))
    list = newList
  } else {
    const offset = current.length
    await getRepositories().downloads.upsert(downloadInfos.map((info, index) => toRecord(info, offset + index)))
    list = [...current, ...downloadInfos]
  }
}

/**
 * 批量更新列表信息
 * @param lists 列表信息
 */
export const downloadInfoUpdate = async(lists: FMD.Download.ListItem[]): Promise<void> => {
  if (!list) await initDownloadList()
  const current = list!
  const records = lists.map(info => {
    const index = current.findIndex(item => item.id === info.id)
    return toRecord(info, index >= 0 ? index : 0)
  })
  await getRepositories().downloads.upsert(records)
  for (const item of lists) {
    const index = current.findIndex(info => info.id === item.id)
    if (index < 0) continue
    current.splice(index, 1, item)
  }
}


/**
 * 删除下载列表
 * @param ids 歌曲id
 */
export const downloadInfoRemove = async(ids: string[]): Promise<void> => {
  await getRepositories().downloads.remove(ids)
  if (list) {
    const idSet = new Set<string>(ids)
    list = list.filter(task => !idSet.has(task.id))
  }
}

/**
 * 清空下载列表
 */
export const downloadInfoClear = async(): Promise<void> => {
  await getRepositories().downloads.clear()
  list = []
}
