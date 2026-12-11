import type { SqliteKysely } from '../kysely'
import type { SyncOplogTable } from '../db-types'

export interface SyncOplogInput {
  hlc: string
  entity: string
  entityId: string
  op: string
  payload: string
}

export class SyncOplogRepository {
  constructor(private readonly db: SqliteKysely) {}

  async latestSeq(deviceId: string): Promise<number> {
    const row = await this.db.selectFrom('sync_oplog')
      .select(eb => eb.fn.max<number>('seq').as('seq'))
      .where('device_id', '=', deviceId)
      .executeTakeFirst()
    return Number(row?.seq ?? 0)
  }

  async append(deviceId: string, entries: SyncOplogInput[]): Promise<number[]> {
    if (!entries.length) return []
    return await this.db.transaction().execute(async(trx) => {
      const row = await trx.selectFrom('sync_oplog')
        .select(eb => eb.fn.max<number>('seq').as('seq'))
        .where('device_id', '=', deviceId)
        .executeTakeFirst()
      let seq = Number(row?.seq ?? 0)
      const seqs: number[] = []
      for (const entry of entries) {
        seq += 1
        await trx.insertInto('sync_oplog')
          .values({
            device_id: deviceId,
            seq,
            hlc: entry.hlc,
            entity: entry.entity,
            entity_id: entry.entityId,
            op: entry.op,
            payload: entry.payload,
          })
          .execute()
        seqs.push(seq)
      }
      return seqs
    })
  }

  async listSince(deviceId: string, sinceSeq = 0, limit = 500): Promise<SyncOplogTable[]> {
    return await this.db.selectFrom('sync_oplog')
      .selectAll()
      .where('device_id', '=', deviceId)
      .where('seq', '>', sinceSeq)
      .orderBy('seq', 'asc')
      .limit(limit)
      .execute()
  }

  async prune(deviceId: string, maxSeq: number): Promise<number> {
    if (maxSeq <= 0) return 0
    const result = await this.db.deleteFrom('sync_oplog')
      .where('device_id', '=', deviceId)
      .where('seq', '<=', maxSeq)
      .executeTakeFirst()
    return Number(result.numDeletedRows)
  }

  async count(deviceId?: string): Promise<number> {
    let query = this.db.selectFrom('sync_oplog')
      .select(eb => eb.fn.countAll<number>().as('count'))
    if (deviceId) query = query.where('device_id', '=', deviceId)
    const row = await query.executeTakeFirst()
    return Number(row?.count ?? 0)
  }
}
