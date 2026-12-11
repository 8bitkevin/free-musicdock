// 下载完成后的媒体元信息写入：由渲染层 worker 迁移到 Main。

import { setMeta } from '@common/utils/musicMeta'
import type { DownloadProxy, WriteMetaInfo } from '@shared/download'
import { buildLyrics } from './lrcTool'

export const writeMeta = async(
  info: WriteMetaInfo,
  lyric: FMD.Music.LyricInfo,
  proxy?: DownloadProxy,
) => {
  const { filePath, isEmbedLyricFmd, isEmbedLyricT, isEmbedLyricR, ...meta } = info
  setMeta(filePath, { ...meta, lyrics: buildLyrics(lyric, isEmbedLyricFmd, isEmbedLyricT, isEmbedLyricR) }, proxy)
}
