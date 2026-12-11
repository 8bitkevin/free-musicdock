import type { SqliteKysely } from '../kysely'

export interface HistoryInput {
  id: string
  trackId: string
  playedAt?: number
  sourceProvider?: string | null
}

export interface HistoryItemView {
  id: string
  trackId: string
  title: string
  artistKey: string
  playedAt: number
  sourceProvider: string | null
}

export class HistoryRepository {
  constructor(private readonly db: SqliteKysely) {}

  async add(input: HistoryInput): Promise<void> {
    await this.db.insertInto('play_history')
      .values({
        id: input.id,
        track_id: input.trackId,
        played_at: input.playedAt ?? Date.now(),
        source_provider: input.sourceProvider ?? null,
      })
      .execute()
  }

  async recent(limit = 50): Promise<HistoryItemView[]> {
    return await this.db.selectFrom('play_history as h')
      .innerJoin('track as t', 't.id', 'h.track_id')
      .select([
        'h.id as id',
        'h.track_id as trackId',
        't.title as title',
        't.artist_key as artistKey',
        'h.played_at as playedAt',
        'h.source_provider as sourceProvider',
      ])
      .orderBy('h.played_at', 'desc')
      .limit(limit)
      .execute()
  }

  async clear(): Promise<number> {
    const result = await this.db.deleteFrom('play_history').executeTakeFirst()
    return Number(result.numDeletedRows)
  }
}
