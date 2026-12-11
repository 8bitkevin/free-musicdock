// SQLite v3 初始化：打开库、应用 PRAGMA、建表、校验版本与完整性。

import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import {
  PRAGMAS,
  REQUIRED_INDEXES,
  REQUIRED_TABLES,
  SCHEMA_STATEMENTS,
  SCHEMA_VERSION,
} from './schema'

export interface OpenSqliteDatabaseOptions {
  filePath: string
  nativeBinding?: string
  /** 是否在版本为 0 时自动建表；迁移 runner 需要关闭。 */
  autoInit?: boolean
  /** 只读打开，用于迁移失败后的导出与诊断。 */
  readonly?: boolean
}

export interface OpenedSqliteDatabase {
  db: Database.Database
  created: boolean
  close: () => void
}

export interface SchemaCheckResult {
  ok: boolean
  missing: string[]
}

const applyPragmas = (db: Database.Database): void => {
  for (const pragma of PRAGMAS) db.pragma(pragma)
}

export const getUserVersion = (db: Database.Database): number => {
  return db.pragma('user_version', { simple: true }) as number
}

const initSchema = (db: Database.Database): void => {
  db.transaction(() => {
    for (const sql of SCHEMA_STATEMENTS) db.exec(sql)
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
  })()
}

export const checkIntegrity = (db: Database.Database): string => {
  return db.pragma('integrity_check', { simple: true }) as string
}

export const checkSchema = (db: Database.Database): SchemaCheckResult => {
  const rows = db.prepare(
    "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'",
  ).all() as Array<{ name: string, type: string }>

  const names = new Set(rows.map(row => row.name))
  const missing: string[] = [
    ...REQUIRED_TABLES.filter(name => !names.has(name)),
    ...REQUIRED_INDEXES.filter(name => !names.has(name)),
  ]
  if (getUserVersion(db) !== SCHEMA_VERSION) missing.push(`user_version=${SCHEMA_VERSION}`)
  return { ok: missing.length === 0, missing }
}

export const openSqliteDatabase = (options: OpenSqliteDatabaseOptions): OpenedSqliteDatabase => {  const { filePath, nativeBinding, autoInit = true, readonly = false } = options
  const existed = fs.existsSync(filePath)
  if (!existed && !readonly) fs.mkdirSync(path.dirname(filePath), { recursive: true })

  const db = new Database(filePath, readonly
    ? { readonly: true, fileMustExist: true, ...(nativeBinding == null ? {} : { nativeBinding }) }
    : (nativeBinding == null ? undefined : { nativeBinding }))
  try {
    if (!readonly) applyPragmas(db)

    const version = existed ? getUserVersion(db) : 0
    if (!readonly && autoInit && version === 0) initSchema(db)

    const effectiveVersion = getUserVersion(db)
    if (!readonly && autoInit && effectiveVersion !== 0 && effectiveVersion !== SCHEMA_VERSION) {
      throw new Error(`Unsupported schema version: ${effectiveVersion}`)
    }
    if (effectiveVersion !== 0 && (readonly || autoInit)) {
      const integrity = checkIntegrity(db)
      if (integrity !== 'ok') throw new Error(`Integrity check failed: ${integrity}`)

      const schema = checkSchema(db)
      if (!schema.ok) throw new Error(`Schema incomplete: ${schema.missing.join(', ')}`)
    }
  } catch (err) {
    db.close()
    throw err
  }

  return {
    db,
    created: !existed,
    close: () => db.close(),
  }
}

export const openReadonlySqliteDatabase = (
  options: Omit<OpenSqliteDatabaseOptions, 'autoInit' | 'readonly'>,
): OpenedSqliteDatabase => {
  return openSqliteDatabase({ ...options, autoInit: false, readonly: true })
}
