// 本地音乐库文件能力的共享契约：channel、类型与入参校验。
// 该模块保持纯函数，不依赖 Electron / Node / DOM。

export const LIBRARY_REQUEST_CHANNEL = 'fmd:library:request'

export type LibraryList =
  | FMD.List.MyDefaultListInfoFull
  | FMD.List.MyLoveListInfoFull
  | FMD.List.UserListInfoFull

export interface FmdLibraryApi {
  library: {
    createLocalMusicInfos: (filePaths: string[]) => Promise<FMD.Music.MusicInfoLocal[]>
    getMusicFilePic: (filePath: string) => Promise<string>
    getMusicFileLyric: (filePath: string) => Promise<FMD.Music.LyricInfo | null>
    exportPlayListToText: (savePath: string, lists: LibraryList[], isMerge: boolean) => Promise<void>
    exportPlayListToCSV: (savePath: string, lists: LibraryList[], isMerge: boolean, header: string) => Promise<void>
    saveFmdConfigFile: (path: string, data: unknown) => Promise<void>
    readFmdConfigFile: (path: string) => Promise<unknown>
  }
}

export type FmdLibraryRequest =
  | { op: 'create-local-music', filePaths: string[] }
  | { op: 'music-file-pic', filePath: string }
  | { op: 'music-file-lyric', filePath: string }
  | { op: 'export-text', savePath: string, lists: LibraryList[], isMerge: boolean }
  | { op: 'export-csv', savePath: string, lists: LibraryList[], isMerge: boolean, header: string }
  | { op: 'save-config', path: string, data: unknown }
  | { op: 'read-config', path: string }

export type FmdLibraryResult =
  | { ok: true, value: unknown }
  | { ok: false, error: string }

const maxPathLength = 4096

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const toPath = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value || value.length > maxPathLength || value.includes('\0')) {
    throw new Error(`Invalid ${field}`)
  }
  return value
}

const toStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) throw new Error('Invalid filePaths')
  const result: string[] = []
  for (const item of value) result.push(toPath(item, 'file path'))
  return result
}

const toLists = (value: unknown): LibraryList[] => {
  if (!Array.isArray(value)) throw new Error('Invalid lists')
  return value as LibraryList[]
}

export const normalizeLibraryRequest = (input: unknown): FmdLibraryRequest => {
  if (!isRecord(input)) throw new Error('Invalid library payload')

  switch (input.op) {
    case 'create-local-music':
      return { op: 'create-local-music', filePaths: toStringArray(input.filePaths) }

    case 'music-file-pic':
      return { op: 'music-file-pic', filePath: toPath(input.filePath, 'music file path') }

    case 'music-file-lyric':
      return { op: 'music-file-lyric', filePath: toPath(input.filePath, 'music file path') }

    case 'export-text':
      return {
        op: 'export-text',
        savePath: toPath(input.savePath, 'save path'),
        lists: toLists(input.lists),
        isMerge: input.isMerge === true,
      }

    case 'export-csv':
      return {
        op: 'export-csv',
        savePath: toPath(input.savePath, 'save path'),
        lists: toLists(input.lists),
        isMerge: input.isMerge === true,
        header: typeof input.header === 'string' ? input.header : '',
      }

    case 'save-config':
      return { op: 'save-config', path: toPath(input.path, 'config path'), data: input.data }

    case 'read-config':
      return { op: 'read-config', path: toPath(input.path, 'config path') }

    default:
      throw new Error(`Unsupported library op: ${String(input.op)}`)
  }
}
