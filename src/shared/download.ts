// 下载能力的共享契约：下载由 Main 执行，渲染层通过 preload 调用并订阅进度事件。
// 该模块保持纯函数，不依赖 Electron / Node / DOM。

export const DOWNLOAD_REQUEST_CHANNEL = 'fmd:download:request'
export const DOWNLOAD_ACTION_CHANNEL = 'fmd:download:action'

export type DownloadProxy = { host: string, port: number }

export interface DownloadActionEvent {
  id: string
  action: FMD.Download.DownloadTaskActions
}

export interface WriteMetaInfo {
  filePath: string
  isEmbedLyricFmd: boolean
  isEmbedLyricT: boolean
  isEmbedLyricR: boolean
  title: string
  artist: string
  album: string
  APIC: string | null
}

export interface SaveLrcInfo {
  filePath: string
  format: 'gbk' | 'utf8'
  downloadFmdlrc: boolean
  downloadTlrc: boolean
  downloadRlrc: boolean
}

export interface FmdDownloadApi {
  download: {
    createDownloadTasks: (
      list: FMD.Music.MusicInfoOnline[],
      quality: FMD.Quality,
      fileNameFormat: string,
      qualityList: FMD.QualityList,
      listId?: string,
    ) => Promise<FMD.Download.ListItem[]>
    startTask: (
      downloadInfo: FMD.Download.ListItem,
      savePath: string,
      skipExistFile: boolean,
      proxy?: DownloadProxy,
    ) => Promise<void>
    pauseTask: (id: string) => Promise<void>
    removeTask: (id: string) => Promise<void>
    updateUrl: (id: string, url: string) => Promise<void>
    writeMeta: (info: WriteMetaInfo, lyric: FMD.Music.LyricInfo, proxy?: DownloadProxy) => Promise<void>
    saveLrc: (lrcData: FMD.Music.LyricInfo, info: SaveLrcInfo) => Promise<void>
    onAction: (listener: (event: DownloadActionEvent) => void) => () => void
  }
}

export type FmdDownloadRequest =
  | {
    op: 'create-tasks'
    list: FMD.Music.MusicInfoOnline[]
    quality: FMD.Quality
    fileNameFormat: string
    qualityList: FMD.QualityList
    listId?: string
  }
  | { op: 'start', downloadInfo: FMD.Download.ListItem, savePath: string, skipExistFile: boolean, proxy?: DownloadProxy }
  | { op: 'pause', id: string }
  | { op: 'remove', id: string }
  | { op: 'update-url', id: string, url: string }
  | { op: 'write-meta', info: WriteMetaInfo, lyric: FMD.Music.LyricInfo, proxy?: DownloadProxy }
  | { op: 'save-lrc', lrcData: FMD.Music.LyricInfo, info: SaveLrcInfo }

export type FmdDownloadResult =
  | { ok: true, value: unknown }
  | { ok: false, error: string }

const maxIdLength = 512

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const toId = (value: unknown): string => {
  if (typeof value !== 'string' || !value || value.length > maxIdLength) throw new Error('Invalid download id')
  return value
}

const toProxy = (value: unknown): DownloadProxy | undefined => {
  if (value == null) return undefined
  if (!isRecord(value)) throw new Error('Invalid download proxy')
  const host = value.host
  const port = value.port
  if (typeof host !== 'string' || !host) throw new Error('Invalid download proxy host')
  if (typeof port !== 'number' || !Number.isFinite(port)) throw new Error('Invalid download proxy port')
  return { host, port }
}

export const normalizeDownloadRequest = (input: unknown): FmdDownloadRequest => {
  if (!isRecord(input)) throw new Error('Invalid download payload')

  switch (input.op) {
    case 'create-tasks':
      if (!Array.isArray(input.list)) throw new Error('Invalid download list')
      if (typeof input.fileNameFormat !== 'string') throw new Error('Invalid fileNameFormat')
      if (!isRecord(input.qualityList)) throw new Error('Invalid qualityList')
      return {
        op: 'create-tasks',
        list: input.list as FMD.Music.MusicInfoOnline[],
        quality: input.quality as FMD.Quality,
        fileNameFormat: input.fileNameFormat,
        qualityList: input.qualityList as FMD.QualityList,
        listId: typeof input.listId === 'string' ? input.listId : undefined,
      }

    case 'start':
      if (!isRecord(input.downloadInfo)) throw new Error('Invalid downloadInfo')
      if (typeof input.savePath !== 'string' || !input.savePath) throw new Error('Invalid savePath')
      return {
        op: 'start',
        downloadInfo: input.downloadInfo as unknown as FMD.Download.ListItem,
        savePath: input.savePath,
        skipExistFile: input.skipExistFile === true,
        proxy: toProxy(input.proxy),
      }

    case 'pause':
      return { op: 'pause', id: toId(input.id) }

    case 'remove':
      return { op: 'remove', id: toId(input.id) }

    case 'update-url':
      if (typeof input.url !== 'string') throw new Error('Invalid download url')
      return { op: 'update-url', id: toId(input.id), url: input.url }

    case 'write-meta':
      if (!isRecord(input.info)) throw new Error('Invalid write info')
      return {
        op: 'write-meta',
        info: input.info as unknown as WriteMetaInfo,
        lyric: (input.lyric ?? { lyric: '' }) as FMD.Music.LyricInfo,
        proxy: toProxy(input.proxy),
      }

    case 'save-lrc':
      if (!isRecord(input.info)) throw new Error('Invalid lrc info')
      return {
        op: 'save-lrc',
        lrcData: (input.lrcData ?? { lyric: '' }) as FMD.Music.LyricInfo,
        info: input.info as unknown as SaveLrcInfo,
      }

    default:
      throw new Error(`Unsupported download op: ${String(input.op)}`)
  }
}
