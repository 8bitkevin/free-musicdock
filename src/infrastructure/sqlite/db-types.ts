// SQLite v3 表类型：与 schema.ts 中的列一一对应。

import type { Generated } from 'kysely'

export interface TrackTable {
  id: string
  title: string
  artist_key: string
  album: string | null
  duration_ms: number
  isrc: string | null
  /** 兼容旧版 MusicInfo 的完整 JSON；插入时应显式提供默认值。 */
  music_info_json: string
  created_at: number
  updated_at: number
}

export interface TrackSourceTable {
  track_id: string
  provider_id: string
  provider_track_id: string
  quality_mask: number
  last_seen_at: number
}

export interface PlaylistTable {
  id: string
  name: string
  kind: string
  created_at: number
  updated_at: number
  revision: number
  meta_json: string
  position: number
}

export interface PlaylistItemTable {
  playlist_id: string
  track_id: string
  position: number
  added_at: number
}

export interface PlayHistoryTable {
  id: string
  track_id: string
  played_at: number
  source_provider: string | null
}

export interface StreamCacheTable {
  track_id: string
  provider_id: string
  quality: string
  url: string
  expires_at: number
}

export interface LyricCacheTable {
  track_id: string
  provider_id: string
  payload: string
  fetched_at: number
}

export interface DownloadTable {
  id: string
  track_id: string
  status: string
  file_path: string | null
  quality: string
  progress: number
  updated_at: number
  is_complete: number
  status_text: string
  downloaded: number
  total: number
  url: string
  ext: string
  file_name: string
  music_info_json: string
  position: number
}

export interface SettingTable {
  key: string
  value_json: string
  updated_at: number
  hlc: string | null
}

export interface SyncOplogTable {
  device_id: string
  seq: number
  hlc: string
  entity: string
  entity_id: string
  op: string
  payload: string
}

export interface DislikeTable {
  content: string
}

export interface MusicOtherSourceTable {
  music_id: string
  id: string
  name: string
  singer: string
  source: string
  meta_json: string
  position: number
}

export interface SyncConflictTable {
  id: Generated<number>
  device_id: string
  detected_at: number
  entity: string
  entity_id: string
  local_value: string | null
  remote_value: string | null
  winner_hlc: string
  loser_hlc: string
  resolved_value: string
}

export interface SqliteDatabase {
  track: TrackTable
  track_source: TrackSourceTable
  playlist: PlaylistTable
  playlist_item: PlaylistItemTable
  play_history: PlayHistoryTable
  stream_cache: StreamCacheTable
  lyric_cache: LyricCacheTable
  download: DownloadTable
  setting: SettingTable
  sync_oplog: SyncOplogTable
  dislike: DislikeTable
  music_other_source: MusicOtherSourceTable
  sync_conflict: SyncConflictTable
}
