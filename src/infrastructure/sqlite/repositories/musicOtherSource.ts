import type { SqliteKysely } from '../kysely'

export interface MusicOtherSourceInput {
  id: string
  name: string
  singer: string
  source: string
  meta?: unknown
}

export interface MusicOtherSourceView<T = unknown> {
  id: string
  name: string
  singer: string
  source: string
  meta: T
}

export class MusicOtherSourceRepository {
  constructor(private readonly db: SqliteKysely) {}

  async list<T = unknown>(musicId: string): Promise<MusicOtherSourceView<T>[]> {
    const rows = await this.db.selectFrom('music_other_source')
      .select(['id', 'name', 'singer', 'source', 'meta_json'])
      .where('music_id', '=', musicId)
      .orderBy('position', 'asc')
      .execute()

    return rows.map(row => {
      let meta: T
      try {
        meta = JSON.parse(row.meta_json) as T
      } catch {
        meta = {} as T
      }
      return {
        id: row.id,
        name: row.name,
        singer: row.singer,
        source: row.source,
        meta,
      }
    })
  }

  async replace(musicId: string, items: MusicOtherSourceInput[]): Promise<void> {
    await this.db.transaction().execute(async(trx) => {
      await trx.deleteFrom('music_other_source').where('music_id', '=', musicId).execute()
      if (!items.length) return
      await trx.insertInto('music_other_source')
        .values(items.map((item, index) => ({
          music_id: musicId,
          id: item.id,
          name: item.name,
          singer: item.singer,
          source: item.source,
          meta_json: JSON.stringify(item.meta ?? {}),
          position: index,
        })))
        .execute()
    })
  }

  async remove(musicIds: string[]): Promise<number> {
    if (!musicIds.length) return 0
    const result = await this.db.deleteFrom('music_other_source')
      .where('music_id', 'in', musicIds)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async clear(): Promise<number> {
    const result = await this.db.deleteFrom('music_other_source').executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async count(): Promise<number> {
    const row = await this.db.selectFrom('music_other_source')
      .select(eb => eb.fn.countAll<number>().as('count'))
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }
}
