import type { SqliteKysely } from '../kysely'
import type { PlaylistTable } from '../db-types'
import type { MusicInfoLike } from './track'

export interface PlaylistInput {
  id: string
  name: string
  kind: string
}

export interface UserListInfo {
  id: string
  name: string
  source?: string | null
  sourceListId?: string | null
  locationUpdateTime?: number | null
  position: number
}

export interface PlaylistItemView {
  trackId: string
  title: string
  artistKey: string
  album: string | null
  durationMs: number
  position: number
  addedAt: number
}

export interface PlaylistMusicItem<T> {
  position: number
  /** 兼容 JSON 解析失败时为 null，调用方可回退到 PlaylistItemView。 */
  musicInfo: T | null
}

export class PlaylistRepository {
  constructor(private readonly db: SqliteKysely) {}

  async create(input: PlaylistInput, now = Date.now()): Promise<void> {
    await this.db.insertInto('playlist')
      .values({
        id: input.id,
        name: input.name,
        kind: input.kind,
        created_at: now,
        updated_at: now,
        revision: 0,
        meta_json: '{}',
        position: 0,
      })
      .onConflict(oc => oc.column('id').doNothing())
      .execute()
  }

  async get(id: string): Promise<PlaylistTable | undefined> {
    return await this.db.selectFrom('playlist').selectAll().where('id', '=', id).executeTakeFirst()
  }

  async list(): Promise<PlaylistTable[]> {
    return await this.db.selectFrom('playlist').selectAll().orderBy('created_at', 'asc').execute()
  }

  async listUserLists(): Promise<UserListInfo[]> {
    const rows = await this.db.selectFrom('playlist')
      .select(['id', 'name', 'meta_json', 'position'])
      .where('kind', '=', 'user')
      .orderBy('position', 'asc')
      .execute()
    return rows.map(row => {
      let meta: Record<string, unknown> = {}
      try {
        const parsed: unknown = JSON.parse(row.meta_json)
        if (typeof parsed === 'object' && parsed !== null) meta = parsed as Record<string, unknown>
      } catch {}
      return {
        id: row.id,
        name: row.name,
        source: typeof meta.source === 'string' ? meta.source : null,
        sourceListId: typeof meta.sourceListId === 'string' ? meta.sourceListId : null,
        locationUpdateTime: typeof meta.locationUpdateTime === 'number' ? meta.locationUpdateTime : null,
        position: row.position,
      }
    })
  }

  async saveUserLists(lists: UserListInfo[], clear = false, now = Date.now()): Promise<void> {
    if (clear) await this.db.deleteFrom('playlist').where('kind', '=', 'user').execute()
    for (const list of lists) {
      const meta = JSON.stringify({
        source: list.source,
        sourceListId: list.sourceListId,
        locationUpdateTime: list.locationUpdateTime,
      })
      await this.db.insertInto('playlist')
        .values({
          id: list.id,
          name: list.name,
          kind: 'user',
          created_at: now,
          updated_at: now,
          revision: 0,
          meta_json: meta,
          position: list.position,
        })
        .onConflict(oc => oc.column('id').doUpdateSet({
          name: list.name,
          meta_json: meta,
          position: list.position,
          updated_at: now,
        }))
        .execute()
    }
  }

  async deleteUserLists(ids: string[]): Promise<void> {
    if (!ids.length) return
    await this.db.deleteFrom('playlist').where('id', 'in', ids).execute()
  }

  async rename(id: string, name: string, now = Date.now()): Promise<void> {
    await this.db.updateTable('playlist')
      .set({ name, updated_at: now })
      .where('id', '=', id)
      .execute()
  }

  async remove(id: string): Promise<number> {
    const result = await this.db.deleteFrom('playlist').where('id', '=', id).executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async addItem(playlistId: string, trackId: string, position: number, addedAt = Date.now()): Promise<void> {
    await this.db.insertInto('playlist_item')
      .values({ playlist_id: playlistId, track_id: trackId, position, added_at: addedAt })
      .onConflict(oc => oc.columns(['playlist_id', 'track_id']).doUpdateSet({ position, added_at: addedAt }))
      .execute()
  }

  async moveItem(playlistId: string, trackId: string, position: number): Promise<void> {
    await this.db.updateTable('playlist_item')
      .set({ position })
      .where('playlist_id', '=', playlistId)
      .where('track_id', '=', trackId)
      .execute()
  }

  async removeItem(playlistId: string, trackId: string): Promise<number> {
    const result = await this.db.deleteFrom('playlist_item')
      .where('playlist_id', '=', playlistId)
      .where('track_id', '=', trackId)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async listItems(playlistId: string): Promise<PlaylistItemView[]> {
    const rows = await this.db.selectFrom('playlist_item as pi')
      .innerJoin('track as t', 't.id', 'pi.track_id')
      .select([
        't.id as trackId',
        't.title as title',
        't.artist_key as artistKey',
        't.album as album',
        't.duration_ms as durationMs',
        'pi.position as position',
        'pi.added_at as addedAt',
      ])
      .where('pi.playlist_id', '=', playlistId)
      .orderBy('pi.position', 'asc')
      .execute()
    return rows
  }

  /**
   * 按顺序返回列表内歌曲的完整 MusicInfo JSON。
   */
  async listMusicInfos<T = Record<string, unknown>>(playlistId: string): Promise<PlaylistMusicItem<T>[]> {
    const rows = await this.db.selectFrom('playlist_item as pi')
      .innerJoin('track as t', 't.id', 'pi.track_id')
      .select([
        'pi.position as position',
        't.music_info_json as musicInfoJson',
      ])
      .where('pi.playlist_id', '=', playlistId)
      .orderBy('pi.position', 'asc')
      .execute()

    return rows.map(row => {
      try {
        return {
          position: row.position,
          musicInfo: JSON.parse(row.musicInfoJson) as T,
        }
      } catch {
        return {
          position: row.position,
          musicInfo: null,
        }
      }
    })
  }

  async addMusicItems(
    playlistId: string,
    entries: Array<{ musicInfo: MusicInfoLike, position: number }>,
    now = Date.now(),
  ): Promise<void> {
    if (!entries.length) return
    await this.db.transaction().execute(async(trx) => {
      for (const entry of entries) {
        const info = entry.musicInfo
        const trackRow = {
          title: info.name,
          artist_key: info.singer,
          album: info.meta?.albumName ?? null,
          duration_ms: 0,
          isrc: null,
          music_info_json: JSON.stringify(info),
          updated_at: now,
        }
        await trx.insertInto('track')
          .values({ id: info.id, created_at: now, ...trackRow })
          .onConflict(oc => oc.column('id').doUpdateSet(trackRow))
          .execute()
        await trx.insertInto('playlist_item')
          .values({
            playlist_id: playlistId,
            track_id: info.id,
            position: entry.position,
            added_at: now,
          })
          .onConflict(oc => oc.columns(['playlist_id', 'track_id']).doUpdateSet({
            position: entry.position,
            added_at: now,
          }))
          .execute()
      }
    })
  }

  async removeItems(playlistId: string, trackIds: string[]): Promise<number> {
    if (!trackIds.length) return 0
    const result = await this.db.deleteFrom('playlist_item')
      .where('playlist_id', '=', playlistId)
      .where('track_id', 'in', trackIds)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async clearItems(playlistId: string): Promise<number> {
    const result = await this.db.deleteFrom('playlist_item')
      .where('playlist_id', '=', playlistId)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async setItemPositions(playlistId: string, orderedTrackIds: string[]): Promise<void> {
    if (!orderedTrackIds.length) return
    await this.db.transaction().execute(async(trx) => {
      for (const [position, trackId] of orderedTrackIds.entries()) {
        await trx.updateTable('playlist_item')
          .set({ position })
          .where('playlist_id', '=', playlistId)
          .where('track_id', '=', trackId)
          .execute()
      }
    })
  }

  async hasItem(playlistId: string, trackId: string): Promise<boolean> {
    const row = await this.db.selectFrom('playlist_item')
      .select('track_id')
      .where('playlist_id', '=', playlistId)
      .where('track_id', '=', trackId)
      .executeTakeFirst()
    return row != null
  }

  async getItemPosition(playlistId: string, trackId: string): Promise<number | null> {
    const row = await this.db.selectFrom('playlist_item')
      .select('position')
      .where('playlist_id', '=', playlistId)
      .where('track_id', '=', trackId)
      .executeTakeFirst()
    return row?.position ?? null
  }

  async listsContaining(trackId: string): Promise<string[]> {
    const rows = await this.db.selectFrom('playlist_item')
      .select('playlist_id')
      .where('track_id', '=', trackId)
      .execute()
    return rows.map(row => row.playlist_id)
  }
}
