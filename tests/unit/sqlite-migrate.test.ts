import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkIntegrity,
  getUserVersion,
  openReadonlySqliteDatabase,
  openSqliteDatabase,
  restoreBackup,
  runMigrations,
  MIGRATIONS,
  SCHEMA_VERSION,
  type OpenedSqliteDatabase,
  type SqliteMigration,
} from '../../src/infrastructure/sqlite'

let root: string
let databasePath: string
let opened: OpenedSqliteDatabase | null = null

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-migrate-'))
  databasePath = path.join(root, 'free-musicdock.db')
})

afterEach(() => {
  opened?.close()
  opened = null
  rmSync(root, { recursive: true, force: true })
})

const tableNames = (db: OpenedSqliteDatabase['db']): string[] => {
  return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>)
    .map(row => row.name)
}

describe('sqlite migrate runner', () => {
  it('从空库迁移到目标版本并保持幂等', () => {
    const database = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    opened = database
    const first = runMigrations(database.db, { filePath: databasePath })

    expect(first.fromVersion).toBe(0)
    expect(first.toVersion).toBe(SCHEMA_VERSION)
    expect(first.applied).toEqual([3, 4, 5, 6, 7, 8, 9, 10, SCHEMA_VERSION])
    expect(first.backupPath).toBeTruthy()
    expect(checkIntegrity(database.db)).toBe('ok')

    // 新建数据库也需要内置列表行，否则首次播放写入 playlist_item 会触发外键错误
    const playlistIds = (database.db.prepare("SELECT id FROM playlist WHERE kind = 'system' ORDER BY id").all() as Array<{ id: string }>)
      .map(row => row.id)
    expect(playlistIds).toEqual(['default', 'love', 'temp'])

    const second = runMigrations(database.db, { filePath: databasePath })
    expect(second.fromVersion).toBe(SCHEMA_VERSION)
    expect(second.toVersion).toBe(SCHEMA_VERSION)
    expect(second.applied).toEqual([])
  })

  it('v4 迁移为旧版 track 表补齐兼容元数据列且可重复执行', () => {
    const database = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    opened = database
    database.db.exec(`CREATE TABLE track (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist_key TEXT NOT NULL,
      album TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      isrc TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`)

    const migration = MIGRATIONS.find(item => item.version === 4)
    expect(migration).toBeTruthy()
    migration!.up(database.db)

    const columns = database.db.prepare('PRAGMA table_info(track)').all() as Array<{ name: string }>
    expect(columns.some(column => column.name === 'music_info_json')).toBe(true)

    migration!.up(database.db)
    const columnsAfter = database.db.prepare('PRAGMA table_info(track)').all() as Array<{ name: string }>
    expect(columnsAfter.filter(column => column.name === 'music_info_json')).toHaveLength(1)
  })

  it('v11 将旧默认的别名显示迁移为平台真实名称', () => {
    const database = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    opened = database
    runMigrations(database.db, { filePath: databasePath })

    const insert = database.db.prepare('INSERT OR REPLACE INTO setting (key, value_json, updated_at) VALUES (?, ?, ?)')
    insert.run('common.sourceNameType', JSON.stringify('alias'), Date.now())

    const migration = MIGRATIONS.find(item => item.version === 11)
    expect(migration).toBeTruthy()
    migration!.up(database.db)
    migration!.up(database.db)

    const row = database.db.prepare('SELECT value_json FROM setting WHERE key = ?').get('common.sourceNameType') as { value_json: string }
    expect(JSON.parse(row.value_json)).toBe('real')
  })

  it('失败迁移在事务中回滚', () => {
    const database = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    opened = database
    const migrations: SqliteMigration[] = [
      {
        version: SCHEMA_VERSION,
        name: '002_broken',
        up: (db) => {
          db.exec('CREATE TABLE broken (id TEXT)')
          throw new Error('boom')
        },
      },
    ]

    expect(() => runMigrations(database.db, { migrations })).toThrow('Migration 002_broken failed: boom')
    expect(getUserVersion(database.db)).toBe(0)
    expect(tableNames(database.db)).not.toContain('broken')
  })

  it('后续迁移失败会回滚本次已执行的全部迁移', () => {
    const database = openSqliteDatabase({ filePath: databasePath })
    opened = database
    const migrations: SqliteMigration[] = [
      {
        version: SCHEMA_VERSION + 1,
        name: '010_first_pending',
        up: db => { db.exec('CREATE TABLE first_pending (id TEXT)') },
      },
      {
        version: SCHEMA_VERSION + 2,
        name: '011_broken_pending',
        up: db => {
          db.exec('CREATE TABLE second_pending (id TEXT)')
          throw new Error('later migration failed')
        },
      },
    ]

    expect(() => runMigrations(database.db, { migrations })).toThrow('Migration 011_broken_pending failed')
    expect(getUserVersion(database.db)).toBe(SCHEMA_VERSION)
    expect(tableNames(database.db)).not.toContain('first_pending')
    expect(tableNames(database.db)).not.toContain('second_pending')
  })

  it('没有待迁移版本时仍校验结构完整性', () => {
    const database = openSqliteDatabase({ filePath: databasePath })
    opened = database
    database.db.exec('DROP TABLE sync_conflict')
    expect(() => runMigrations(database.db)).toThrow('Schema incomplete: sync_conflict')
  })

  it('备份可用于恢复', () => {
    const database = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    opened = database
    const result = runMigrations(database.db, { filePath: databasePath })
    expect(result.backupPath).toBeTruthy()
    expect(getUserVersion(database.db)).toBe(SCHEMA_VERSION)

    database.db.exec('DROP TABLE track')
    database.close()
    opened = null

    restoreBackup(result.backupPath as string, databasePath)
    opened = openSqliteDatabase({ filePath: databasePath, autoInit: false })
    expect(getUserVersion(opened.db)).toBe(0)
  })

  it('只读模式可校验但不可写', () => {
    const database = openSqliteDatabase({ filePath: databasePath })
    database.close()

    const readonly = openReadonlySqliteDatabase({ filePath: databasePath })
    try {
      expect(checkIntegrity(readonly.db)).toBe('ok')
      expect(() => readonly.db.exec('CREATE TABLE blocked (id TEXT)')).toThrow()
    } finally {
      readonly.close()
    }
  })
})
