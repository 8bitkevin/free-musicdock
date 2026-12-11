import type { SqliteKysely } from '../kysely'
import type { DownloadTable } from '../db-types'

export interface DownloadRecord {
  id: string
  trackId: string
  status: string
  statusText: string
  progress: number
  downloaded: number
  total: number
  quality: string
  url: string
  ext: string
  fileName: string
  filePath: string | null
  isComplete: boolean
  musicInfoJson: string
  position: number
  updatedAt?: number
}

const toRow = (record: DownloadRecord, now: number) => ({
  id: record.id,
  track_id: record.trackId,
  status: record.status,
  file_path: record.filePath,
  quality: record.quality,
  progress: record.progress,
  updated_at: record.updatedAt ?? now,
  is_complete: record.isComplete ? 1 : 0,
  status_text: record.statusText,
  downloaded: record.downloaded,
  total: record.total,
  url: record.url,
  ext: record.ext,
  file_name: record.fileName,
  music_info_json: record.musicInfoJson,
  position: record.position,
})

export class DownloadRepository {
  constructor(private readonly db: SqliteKysely) {}

  async list(): Promise<DownloadTable[]> {
    return await this.db.selectFrom('download').selectAll().orderBy('position', 'asc').execute()
  }

  async upsert(records: DownloadRecord[], now = Date.now()): Promise<void> {
    if (!records.length) return
    await this.db.transaction().execute(async(trx) => {
      for (const record of records) {
        const row = toRow(record, now)
        await trx.insertInto('download')
          .values(row)
          .onConflict(oc => oc.column('id').doUpdateSet(row))
          .execute()
      }
    })
  }

  async setPositions(entries: Array<{ id: string, position: number }>): Promise<void> {
    if (!entries.length) return
    await this.db.transaction().execute(async(trx) => {
      for (const entry of entries) {
        await trx.updateTable('download')
          .set({ position: entry.position })
          .where('id', '=', entry.id)
          .execute()
      }
    })
  }

  async remove(ids: string[]): Promise<number> {
    if (!ids.length) return 0
    const result = await this.db.deleteFrom('download').where('id', 'in', ids).executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async clear(): Promise<number> {
    const result = await this.db.deleteFrom('download').executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async count(): Promise<number> {
    const row = await this.db.selectFrom('download')
      .select(eb => eb.fn.countAll<number>().as('count'))
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }
}
