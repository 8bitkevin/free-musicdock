import type { SqliteKysely } from '../kysely'

export interface StreamCacheInput {
  trackId: string
  providerId: string
  quality: string
  url: string
  expiresAt: number
}

export interface LyricCacheInput {
  trackId: string
  providerId: string
  payload: string
  fetchedAt?: number
}

export interface LyricCacheView {
  payload: string
  fetchedAt: number
}

export class CacheRepository {
  constructor(private readonly db: SqliteKysely) {}

  async setStream(input: StreamCacheInput): Promise<void> {
    await this.db.insertInto('stream_cache')
      .values({
        track_id: input.trackId,
        provider_id: input.providerId,
        quality: input.quality,
        url: input.url,
        expires_at: input.expiresAt,
      })
      .onConflict(oc => oc.columns(['track_id', 'provider_id', 'quality']).doUpdateSet({
        url: input.url,
        expires_at: input.expiresAt,
      }))
      .execute()
  }

  async getStream(trackId: string, providerId: string, quality: string): Promise<{ url: string, expiresAt: number } | null> {
    const row = await this.db.selectFrom('stream_cache')
      .select(['url', 'expires_at'])
      .where('track_id', '=', trackId)
      .where('provider_id', '=', providerId)
      .where('quality', '=', quality)
      .executeTakeFirst()
    if (!row) return null
    return { url: row.url, expiresAt: row.expires_at }
  }

  async getStreamUrl(trackId: string, providerId: string, quality: string, now = Date.now()): Promise<string | null> {
    const row = await this.getStream(trackId, providerId, quality)
    if (!row || row.expiresAt <= now) return null
    return row.url
  }

  async deleteExpiredStreams(now = Date.now()): Promise<number> {
    const result = await this.db.deleteFrom('stream_cache').where('expires_at', '<=', now).executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async removeStreams(trackIds: string[]): Promise<number> {
    if (!trackIds.length) return 0
    const result = await this.db.deleteFrom('stream_cache')
      .where('track_id', 'in', trackIds)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async clearStreams(): Promise<number> {
    const result = await this.db.deleteFrom('stream_cache').executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async countStreams(): Promise<number> {
    const row = await this.db.selectFrom('stream_cache')
      .select(eb => eb.fn.countAll<number>().as('count'))
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }

  async setLyric(input: LyricCacheInput): Promise<void> {
    await this.db.insertInto('lyric_cache')
      .values({
        track_id: input.trackId,
        provider_id: input.providerId,
        payload: input.payload,
        fetched_at: input.fetchedAt ?? Date.now(),
      })
      .onConflict(oc => oc.columns(['track_id', 'provider_id']).doUpdateSet({
        payload: input.payload,
        fetched_at: input.fetchedAt ?? Date.now(),
      }))
      .execute()
  }

  async getLyric(trackId: string, providerId: string): Promise<LyricCacheView | null> {
    const row = await this.db.selectFrom('lyric_cache')
      .select(['payload', 'fetched_at'])
      .where('track_id', '=', trackId)
      .where('provider_id', '=', providerId)
      .executeTakeFirst()
    if (!row) return null
    return { payload: row.payload, fetchedAt: row.fetched_at }
  }

  async clearLyric(providerId?: string): Promise<number> {
    let query = this.db.deleteFrom('lyric_cache')
    if (providerId) query = query.where('provider_id', '=', providerId)
    const result = await query.executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async removeLyric(trackIds: string[], providerId?: string): Promise<number> {
    if (!trackIds.length) return 0
    let query = this.db.deleteFrom('lyric_cache').where('track_id', 'in', trackIds)
    if (providerId) query = query.where('provider_id', '=', providerId)
    const result = await query.executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async countLyric(providerId?: string): Promise<number> {
    let query = this.db.selectFrom('lyric_cache')
      .select(eb => eb.fn.countAll<number>().as('count'))
    if (providerId) query = query.where('provider_id', '=', providerId)
    const row = await query.executeTakeFirst()
    return Number(row?.count ?? 0)
  }
}
