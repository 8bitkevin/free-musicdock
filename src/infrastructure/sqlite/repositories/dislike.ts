import type { SqliteKysely } from '../kysely'

export class DislikeRepository {
  constructor(private readonly db: SqliteKysely) {}

  async list(): Promise<string[]> {
    const rows = await this.db.selectFrom('dislike').select('content').execute()
    return rows.map(row => row.content)
  }

  async add(contents: string[]): Promise<void> {
    if (!contents.length) return
    await this.db.insertInto('dislike')
      .values(contents.map(content => ({ content })))
      .onConflict(oc => oc.column('content').doNothing())
      .execute()
  }

  async replace(contents: string[]): Promise<void> {
    await this.db.transaction().execute(async(trx) => {
      await trx.deleteFrom('dislike').execute()
      if (!contents.length) return
      await trx.insertInto('dislike')
        .values(contents.map(content => ({ content })))
        .onConflict(oc => oc.column('content').doNothing())
        .execute()
    })
  }

  async count(): Promise<number> {
    const row = await this.db.selectFrom('dislike')
      .select(eb => eb.fn.countAll<number>().as('count'))
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }
}
