// 本地音乐文件读取：由渲染层 worker 迁移到 Main，避免渲染进程直接使用 fs。
// 逻辑与原 src/renderer/utils/music.ts / worker/main/music.ts 保持一致。

import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { basename, checkPath, extname, getFileStats, readFile } from '@common/utils/nodejs'
import { formatPlayTime } from '@common/utils/common'
import { decodeKrc } from '@common/utils/lyricUtils/kg'
import { type IAudioMetadata } from 'music-metadata/node'

let prevFileInfo: {
  path: string
  promise: Promise<IAudioMetadata | null>
} = {
  path: '',
  promise: Promise.resolve(null),
}

const getFileMetadata = async(path: string) => {
  if (prevFileInfo.path == path) return prevFileInfo.promise
  prevFileInfo.path = path
  return prevFileInfo.promise = checkPath(path).then(async(isExist) => {
    return isExist ? import('music-metadata/node').then(async({ parseFile }) => parseFile(path)).catch(() => {
      return null
    }) : null
  })
}

/**
 * 创建本地音乐信息对象
 * @param path 文件路径
 */
export const createLocalMusicInfo = async(path: string): Promise<FMD.Music.MusicInfoLocal | null> => {
  if (!await checkPath(path)) return null
  const { parseFile } = await import('music-metadata/node')

  let metadata
  try {
    metadata = await parseFile(path)
  } catch {
    return null
  }

  const ext = extname(path)
  const name = (metadata.common.title || basename(path, ext)).trim()
  const singer = metadata.common.artists?.length ? metadata.common.artists.map(a => a.trim()).join('、') : ''
  const interval = metadata.format.duration ? formatPlayTime(metadata.format.duration) : ''
  const albumName = metadata.common.album?.trim() ?? ''

  return {
    id: path,
    name,
    singer,
    source: 'local',
    interval,
    meta: {
      albumName,
      filePath: path,
      songId: path,
      picUrl: '',
      ext: ext.replace(/^\./, ''),
    },
  }
}

/**
 * 获取歌曲文件封面图片
 * @param path 路径
 */
export const getLocalMusicFilePic = async(path: string) => {
  const filePath = new RegExp('\\' + extname(path) + '$')
  let picPath = path.replace(filePath, '.jpg')
  let stats = await getFileStats(picPath)
  if (stats) return picPath
  picPath = path.replace(filePath, '.png')
  stats = await getFileStats(picPath)
  if (stats) return picPath
  const metadata = await getFileMetadata(path)
  if (!metadata) return null
  const { selectCover } = await import('music-metadata/node')
  return selectCover(metadata.common.picture)
}

const getTempDir = async() => {
  const tempDir = path.join(os.tmpdir(), 'free-music-dock_temp')
  if (!await checkPath(tempDir)) await mkdir(tempDir, { recursive: true })
  return tempDir
}

/**
 * 获取歌曲文件封面：优先返回同目录图片路径，大图写入临时文件，否则返回 data URL。
 */
export const getMusicFilePic = async(filePath: string): Promise<string> => {
  const picture = await getLocalMusicFilePic(filePath)
  if (!picture) return ''
  if (typeof picture == 'string') return picture
  if (picture.data.length > 400_000) {
    try {
      const tempDir = await getTempDir()
      const tempFile = path.join(tempDir, path.basename(filePath) + '.' + picture.format.split('/')[1])
      await writeFile(tempFile, picture.data)
      return tempFile
    } catch {
    }
  }
  return `data:${picture.format};base64,${Buffer.from(picture.data).toString('base64')}`
}

type IComment = NonNullable<IAudioMetadata['common']['comments']> extends Array<infer U> ? U : never

/**
 * 获取歌曲文件歌词
 * @param path 路径
 */
export const getLocalMusicFileLyric = async(path: string): Promise<FMD.Music.LyricInfo | null> => {
  // 尝试读取同目录下的同名lrc文件
  const filePath = new RegExp('\\' + extname(path) + '$')
  let lrcPath = path.replace(filePath, '.lrc')
  let stats = await getFileStats(lrcPath)
  if (stats && stats.size < 1024 * 1024 * 10) {
    const lrcBuf = await readFile(lrcPath)
    const { detect } = await import('jschardet')
    const { confidence, encoding } = detect(lrcBuf)
    if (encoding && confidence > 0.8) {
      const iconv = (await import('iconv-lite')).default
      if (iconv.encodingExists(encoding)) {
        const lrc = iconv.decode(lrcBuf, encoding)
        if (lrc) {
          return {
            lyric: lrc,
          }
        }
      }
    }
  }
  // 尝试读取同目录下的同名krc文件
  lrcPath = path.replace(filePath, '.krc')
  stats = await getFileStats(lrcPath)
  if (stats && stats.size < 1024 * 1024 * 10) {
    const lrcBuf = await readFile(lrcPath)
    try {
      return await decodeKrc(lrcBuf)
    } catch {
    }
  }

  // 尝试读取文件内歌词
  const metadata = await getFileMetadata(path)
  if (!metadata) return null
  for (const info of Object.values(metadata.native)) {
    for (const ust of info) {
      switch (ust.id) {
        case 'LYRICS': {
          const value = typeof ust.value == 'string' ? ust.value : (ust as IComment).text
          if (value && value.length > 10) return { lyric: value }
          break
        }
        case 'USLT': {
          const value = ust.value as IComment
          if (value.text && value.text.length > 10) return { lyric: value.text }
          break
        }
      }
    }
  }
  return null
}

export const parseLyric = (lrc: string): FMD.Music.LyricInfo => {
  const verifyAwlrc = (lrc: string) => {
    return /(?:^|\s*)\[\d+:\d+(?:\.\d+)]<\d+,\d+>.+$/m.test(lrc)
  }
  const verifylrc = (lrc: string) => {
    return /(?:^|\s*)\[\d+:\d+(?:\.\d+)].+$/m.test(lrc)
  }
  const lrcTags = {
    awlrc: {
      name: 'fmdlyric',
      verify: verifyAwlrc,
    },
    lrc: {
      name: 'lyric',
      verify: verifylrc,
    },
    tlrc: {
      name: 'tlyric',
      verify: verifylrc,
    },
    rlrc: {
      name: 'rlyric',
      verify: verifylrc,
    },
  } as const
  const tagRxp = /(?:^|\n\s*)\[awlrc:([^\]]+)]/i
  const lrcRxp = /^(lrc|awlrc|tlrc|rlrc):([^,]+)$/i
  const parse = (content: string) => {
    const lyricInfo: Partial<FMD.Music.LyricInfo> = {}
    const lrcs = content.trim().split(',')
    for (const lrc of lrcs) {
      const result = lrcRxp.exec(lrc.trim())
      if (!result) continue
      const tagKey = result[1]
      const rawData = result[2]
      if (tagKey == null || rawData == null) continue
      const target = lrcTags[tagKey.toLowerCase() as 'tlrc' | 'rlrc' | 'lrc' | 'awlrc']
      if (!target) continue
      const data = Buffer.from(rawData, 'base64').toString('utf-8').trim()
      if (target.verify(data)) lyricInfo[target.name] = data
    }
    return lyricInfo
  }
  let parsedInfo: Partial<FMD.Music.LyricInfo> = {}
  const lyric = lrc.replace(tagRxp, (_: string, p1: string) => {
    parsedInfo = parse(p1)
    return ''
  }).trim()
  return { lyric, ...parsedInfo }
}

export const getMusicFileLyric = async(filePath: string): Promise<FMD.Music.LyricInfo | null> => {
  const lyric = await getLocalMusicFileLyric(filePath)
  if (!lyric) return null
  return (lyric.fmdlyric || lyric.tlyric || lyric.rlyric) ? lyric : parseLyric(lyric.lyric)
}

export const createLocalMusicInfos = async(filePaths: string[]): Promise<FMD.Music.MusicInfoLocal[]> => {
  const list: FMD.Music.MusicInfoLocal[] = []
  for (const path of filePaths) {
    const musicInfo = await createLocalMusicInfo(path)
    if (!musicInfo) continue
    list.push(musicInfo)
  }
  return list
}
