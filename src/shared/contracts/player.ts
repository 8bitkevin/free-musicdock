/**
 * 播放快照契约。
 *
 * 渲染层是播放状态唯一来源；Main 只保留最近一份快照供托盘/歌词/OpenAPI 读取。
 * 该模块保持纯净，不依赖 Electron / Node / DOM。
 */

import { z } from 'zod'

export const playerSnapshotStatusSchema = z.enum([
  'stoped',
  'idle',
  'resolving',
  'loading',
  'playing',
  'paused',
  'error',
])

export const playerSnapshotSchema = z.object({
  status: playerSnapshotStatusSchema,
  name: z.string(),
  singer: z.string(),
  albumName: z.string(),
  picUrl: z.string(),
  /** 秒。 */
  progress: z.number().min(0),
  /** 秒。 */
  duration: z.number().min(0),
  playbackRate: z.number().positive(),
  lyricLineText: z.string(),
  lyricLineAllText: z.string(),
  lyric: z.string(),
  tlyric: z.string(),
  rlyric: z.string(),
  fmdlyric: z.string(),
  collect: z.boolean(),
  volume: z.number().min(0).max(100),
  mute: z.boolean(),
  updatedAt: z.number(),
})

export type PlayerSnapshot = z.infer<typeof playerSnapshotSchema>
export type PlayerSnapshotPatch = Partial<Omit<PlayerSnapshot, 'updatedAt'>>

/** 局部更新：字段可缺省，但不能自带 updatedAt。 */
export const playerSnapshotPatchSchema = playerSnapshotSchema.partial().omit({ updatedAt: true })

export const createPlayerSnapshot = (overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot => ({
  status: 'stoped',
  name: '',
  singer: '',
  albumName: '',
  picUrl: '',
  progress: 0,
  duration: 0,
  playbackRate: 1,
  lyricLineText: '',
  lyricLineAllText: '',
  lyric: '',
  tlyric: '',
  rlyric: '',
  fmdlyric: '',
  collect: false,
  volume: 0,
  mute: false,
  updatedAt: 0,
  ...overrides,
})
