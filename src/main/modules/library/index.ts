// 本地音乐库文件能力的 Main 侧入口：校验入参并注册 IPC。

import { ipcMain } from 'electron'
import { isTrustedIpcSender } from '@main/ipc/sender'
import { readFmdConfigFile, saveFmdConfigFile } from '@common/utils/nodejs'
import {
  LIBRARY_REQUEST_CHANNEL,
  normalizeLibraryRequest,
  type FmdLibraryResult,
} from '@shared/library'
import { exportPlayListToCSV, exportPlayListToText } from './exports'
import {
  createLocalMusicInfos,
  getMusicFileLyric,
  getMusicFilePic,
} from './musicFiles'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

const handleRequest = async(payload: unknown): Promise<FmdLibraryResult> => {
  let request
  try {
    request = normalizeLibraryRequest(payload)
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }

  try {
    switch (request.op) {
      case 'create-local-music':
        return { ok: true, value: await createLocalMusicInfos(request.filePaths) }
      case 'music-file-pic':
        return { ok: true, value: await getMusicFilePic(request.filePath) }
      case 'music-file-lyric':
        return { ok: true, value: await getMusicFileLyric(request.filePath) }
      case 'export-text':
        await exportPlayListToText(request.savePath, request.lists, request.isMerge)
        return { ok: true, value: null }
      case 'export-csv':
        await exportPlayListToCSV(request.savePath, request.lists, request.isMerge, request.header)
        return { ok: true, value: null }
      case 'save-config':
        await saveFmdConfigFile(request.path, request.data)
        return { ok: true, value: null }
      case 'read-config':
        return { ok: true, value: await readFmdConfigFile(request.path) }
      default:
        return { ok: false, error: 'Unsupported library operation' }
    }
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }
}

let isRegistered = false

export default () => {
  if (isRegistered) return
  isRegistered = true

  ipcMain.handle(LIBRARY_REQUEST_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event)) return { ok: false, error: 'Untrusted IPC sender' }
    return handleRequest(payload)
  })
}
