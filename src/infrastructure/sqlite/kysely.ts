// Kysely 实例：复用已有的 better-sqlite3 连接，避免重复打开数据库。

import type BetterSqlite3 from 'better-sqlite3'
import { Kysely, SqliteDialect } from 'kysely'
import type { SqliteDatabase } from './db-types'

export type SqliteKysely = Kysely<SqliteDatabase>

export const createKysely = (database: BetterSqlite3.Database): SqliteKysely => {
  return new Kysely<SqliteDatabase>({
    dialect: new SqliteDialect({ database }),
  })
}
