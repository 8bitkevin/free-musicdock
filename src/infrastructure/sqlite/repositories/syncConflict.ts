import { encodeHlc } from '@domain/sync/hlc'
import type { SyncConflict } from '@domain/sync/oplog'
import type { SqliteKysely } from '../kysely'
import type { SyncConflictTable } from '../db-types'

export type SyncConflictView = Omit<SyncConflictTable, 'id'> & { id: number }

const serialize = (value: unknown): string => JSON.stringify(value ?? null)

export class SyncConflictRepository {
  constructor(private readonly db: SqliteKysely) {}

  async record<T>(deviceId: string, conflicts: SyncConflict<T>[], detectedAt = Date.now()): Promise<void> {
    if (!conflicts.length) return
    await this.db.insertInto('sync_conflict')
      .values(conflicts.map(conflict => ({
        device_id: deviceId,
        detected_at: detectedAt,
        entity: conflict.entity,
        entity_id: conflict.entityId,
        local_value: conflict.local == null ? null : serialize(conflict.local),
        remote_value: conflict.remote == null ? null : serialize(conflict.remote),
        winner_hlc: encodeHlc(conflict.winnerHlc),
        loser_hlc: encodeHlc(conflict.loserHlc),
        resolved_value: serialize(conflict.remote),
      })))
      .execute()
  }

  async recent(limit = 50): Promise<SyncConflictView[]> {
    return await this.db.selectFrom('sync_conflict')
      .selectAll()
      .orderBy('detected_at', 'desc')
      .limit(limit)
      .execute()
  }

  async count(): Promise<number> {
    const row = await this.db.selectFrom('sync_conflict')
      .select(eb => eb.fn.countAll<number>().as('count'))
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }

  async clear(): Promise<number> {
    const result = await this.db.deleteFrom('sync_conflict').executeTakeFirst()
    return Number(result.numDeletedRows)
  }
}
