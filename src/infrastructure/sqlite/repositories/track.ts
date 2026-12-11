import { sql } from 'kysely'
import type { SqliteKysely } from '../kysely'
import type { TrackTable } from '../db-types'

export interface TrackInput {
  id: string
  title: string
  artistKey: string
  album?: string | null
  durationMs?: number
  isrc?: string | null
  /** 完整 MusicInfo JSON；不传时保留已有值。 */
  musicInfoJson?: string
}

/** 兼容旧版渲染层与音源使用的 MusicInfo 字段。 */
export interface MusicInfoLike {
  id: string
  name: string
  singer: string
  source?: string
  interval?: string
  meta?: {
    albumName?: string
    [key: string]: unknown
  }
}

export class TrackRepository {
  constructor(private readonly db: SqliteKysely) {}

  async upsert(input: TrackInput, now = Date.now()): Promise<void> {
    const row = {
      title: input.title,
      artist_key: input.artistKey,
      album: input.album ?? null,
      duration_ms: input.durationMs ?? 0,
      isrc: input.isrc ?? null,
      updated_at: now,
    }
    // 普通 upsert 未提供 JSON 时保留旧值，避免覆盖兼容元数据。
    const updateRow = input.musicInfoJson == null
      ? { ...row, music_info_json: sql<string>`music_info_json` }
      : { ...row, music_info_json: input.musicInfoJson }
    await this.db.insertInto('track')
      .values({ id: input.id, created_at: now, music_info_json: input.musicInfoJson ?? '{}', ...row })
      .onConflict(oc => oc.column('id').doUpdateSet(updateRow))
      .execute()
  }

  /**
   * 写入完整 MusicInfo，同时维护用于检索的去规范化字段。
   */
  async upsertMusicInfo(input: MusicInfoLike, now = Date.now()): Promise<void> {
    await this.upsert({
      id: input.id,
      title: input.name,
      artistKey: input.singer,
      album: input.meta?.albumName ?? null,
      musicInfoJson: JSON.stringify(input),
    }, now)
  }

  async get(id: string): Promise<TrackTable | undefined> {
    return await this.db.selectFrom('track').selectAll().where('id', '=', id).executeTakeFirst()
  }

  async getMusicInfo<T = MusicInfoLike>(id: string): Promise<T | null> {
    const row = await this.get(id)
    if (!row) return null
    try {
      return JSON.parse(row.music_info_json) as T
    } catch {
      return null
    }
  }

  async searchByTitle(keyword: string, limit = 20): Promise<TrackTable[]> {
    return await this.db.selectFrom('track')
      .selectAll()
      .where('title', 'like', `%${keyword}%`)
      .orderBy('updated_at', 'desc')
      .limit(limit)
      .execute()
  }

  async delete(id: string): Promise<number> {
    const result = await this.db.deleteFrom('track').where('id', '=', id).executeTakeFirst()
    return Number(result.numDeletedRows)
  }
}
