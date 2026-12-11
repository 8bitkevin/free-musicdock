/**
 * 音源 Provider 契约。
 *
 * 纯 TypeScript：Provider 只做协议转换，不访问 UI/store、不直接使用 Node/DOM。
 * 失败必须抛 `AppError`，禁止用 `null` 表示失败。
 */

import { AppError } from '../error'

export type Capability =
  | 'search'
  | 'stream'
  | 'lyric'
  | 'picture'
  | 'playlist'
  | 'leaderboard'
  | 'comments'

export type Quality = '128k' | '192k' | '320k' | 'flac' | 'flac24bit' | 'ape' | 'wav'

/** 跨源定位一首歌所需的最小信息；`source` 对应 Provider id。 */
export interface TrackRef {
  readonly id: string
  readonly source: string
}

export interface TrackCandidate extends TrackRef {
  name: string
  singer: string
  album?: string
  /** 时长，毫秒。 */
  durationMs?: number
  /** 兼容旧数据的 mm:ss 文本。 */
  interval?: string
  isrc?: string
  pictureUrl?: string
  /** Provider 私有定位信息（如 hash/songmid/albumId），只在同源内使用。 */
  meta?: Record<string, unknown>
}

export interface SearchQuery {
  keyword: string
  page?: number
  limit?: number
}

export interface StreamResult {
  url: string
  providerId: string
  quality: Quality
  /** 过期时间（epoch ms），0 表示未知。 */
  expiresAt: number
  fromCache?: boolean
}

export interface LyricPayload {
  lyric: string
  tlyric?: string | null
  rlyric?: string | null
  fmdlyric?: string | null
}

export interface PlaylistPayload {
  id: string
  name: string
  tracks: TrackCandidate[]
  pictureUrl?: string
  description?: string
}

export interface CommentItem {
  id: string
  content: string
  author?: string
  timestamp?: number
}

export interface CommentPayload {
  total: number
  comments: CommentItem[]
}

export interface MusicProvider {
  readonly id: string
  readonly name: string
  readonly capabilities: ReadonlySet<Capability>

  search(query: SearchQuery, signal: AbortSignal): Promise<TrackCandidate[]>
  resolveStream(track: TrackRef, quality: Quality, signal: AbortSignal): Promise<StreamResult>

  getLyric?(track: TrackRef, signal: AbortSignal): Promise<LyricPayload>
  getPicture?(track: TrackRef, signal: AbortSignal): Promise<string>
  getPlaylist?(id: string, signal: AbortSignal): Promise<PlaylistPayload>
  getLeaderboard?(id: string, signal: AbortSignal): Promise<TrackCandidate[]>
  getComments?(track: TrackRef, signal: AbortSignal): Promise<CommentPayload>
}

export const hasCapability = (provider: MusicProvider, capability: Capability): boolean =>
  provider.capabilities.has(capability)

/** 调用可选能力前的统一校验，避免各调用点重复判断。 */
export const assertCapability = (provider: MusicProvider, capability: Capability): void => {
  if (hasCapability(provider, capability)) return
  throw new AppError({
    code: 'UNSUPPORTED',
    message: `provider ${provider.id} does not support ${capability}`,
    details: { providerId: provider.id, capability },
  })
}
