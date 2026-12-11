// 渲染层音乐文件存在性检查：经 preload 的 fs 桥完成，不直接使用 node:fs。
// 仅包含 UI 线程需要的判断；worker 侧的扫描逻辑仍保留在原 utils/music.ts。

import { joinPath } from '@shared/path'

export const getLocalFilePath = async(musicInfo: FMD.Music.MusicInfoLocal): Promise<string> => {
  return (await window.fmd.fs.exists(musicInfo.meta.filePath)) ? musicInfo.meta.filePath : ''
}

export const getDownloadFilePath = async(musicInfo: FMD.Download.ListItem, savePath: string): Promise<string> => {
  if (musicInfo.isComplate && !/\.ape$/.test(musicInfo.metadata.fileName)) {
    if (await window.fmd.fs.exists(musicInfo.metadata.filePath)) return musicInfo.metadata.filePath
    const path = joinPath(savePath, musicInfo.metadata.fileName)
    if (await window.fmd.fs.exists(path)) return path
  }
  return ''
}
