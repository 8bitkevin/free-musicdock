// 版本化迁移 runner：备份、事务、失败回滚、完整性校验。

import fs from 'node:fs'
import type Database from 'better-sqlite3'
import { LIST_IDS } from '@common/constants'
import { checkIntegrity, checkSchema, getUserVersion } from './database'
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from './schema'

export interface SqliteMigration {
  version: number
  name: string
  up: (db: Database.Database) => void
}

export const MIGRATIONS: SqliteMigration[] = [
  {
    version: 3,
    name: '001_init',
    up: (db) => {
      for (const sql of SCHEMA_STATEMENTS) db.exec(sql)
    },
  },
  {
    version: 4,
    name: '002_track_music_info',
    up: (db) => {
      const columns = db.prepare('PRAGMA table_info(track)').all() as Array<{ name: string }>
      if (!columns.some(column => column.name === 'music_info_json')) {
        db.exec("ALTER TABLE track ADD COLUMN music_info_json TEXT NOT NULL DEFAULT '{}'")
      }
    },
  },
  {
    version: 5,
    name: '003_dislike_table',
    up: (db) => {
      db.exec('CREATE TABLE IF NOT EXISTS dislike (content TEXT PRIMARY KEY)')
      const hasLegacy = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'dislike_list'",
      ).get()
      if (hasLegacy) {
        db.exec("INSERT OR IGNORE INTO dislike (content) SELECT content FROM dislike_list WHERE type = 'music' AND content IS NOT NULL")
      }
    },
  },
  {
    version: 6,
    name: '004_music_other_source',
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS music_other_source (
        music_id TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        singer TEXT NOT NULL,
        source TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}',
        position INTEGER NOT NULL,
        PRIMARY KEY (music_id, id)
      )`)
      const hasLegacy = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'music_info_other_source'",
      ).get()
      if (hasLegacy) {
        db.exec(`INSERT OR REPLACE INTO music_other_source (music_id, id, name, singer, source, meta_json, position)
          SELECT source_id, id, name, singer, source, meta, "order"
          FROM music_info_other_source`)
      }
    },
  },
  {
    version: 7,
    name: '005_download_metadata',
    up: (db) => {
      const columns = new Set((db.prepare('PRAGMA table_info(download)').all() as Array<{ name: string }>).map(row => row.name))
      const additive: Array<[string, string]> = [
        ['is_complete', 'INTEGER NOT NULL DEFAULT 0'],
        ['status_text', "TEXT NOT NULL DEFAULT ''"],
        ['downloaded', 'INTEGER NOT NULL DEFAULT 0'],
        ['total', 'INTEGER NOT NULL DEFAULT 0'],
        ['url', "TEXT NOT NULL DEFAULT ''"],
        ['ext', "TEXT NOT NULL DEFAULT ''"],
        ['file_name', "TEXT NOT NULL DEFAULT ''"],
        ['music_info_json', "TEXT NOT NULL DEFAULT '{}'"],
        ['position', 'INTEGER NOT NULL DEFAULT 0'],
      ]
      for (const [name, definition] of additive) {
        if (!columns.has(name)) db.exec(`ALTER TABLE download ADD COLUMN ${name} ${definition}`)
      }
    },
  },
  {
    version: 8,
    name: '006_playlist_metadata',
    up: (db) => {
      const columns = new Set((db.prepare('PRAGMA table_info(playlist)').all() as Array<{ name: string }>).map(row => row.name))
      if (!columns.has('meta_json')) db.exec("ALTER TABLE playlist ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'")
      if (!columns.has('position')) db.exec('ALTER TABLE playlist ADD COLUMN position INTEGER NOT NULL DEFAULT 0')

      const hasLegacy = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'my_list'",
      ).get()
      if (!hasLegacy) return
      const rows = db.prepare('SELECT id, source, sourceListId, position, locationUpdateTime FROM my_list').all() as Array<{
        id: string
        source: string | null
        sourceListId: string | null
        position: number | null
        locationUpdateTime: number | null
      }>
      const update = db.prepare("UPDATE playlist SET position = ?, meta_json = ? WHERE id = ? AND kind = 'user'")
      for (const row of rows) {
        update.run(
          row.position ?? 0,
          JSON.stringify({
            source: row.source,
            sourceListId: row.sourceListId,
            locationUpdateTime: row.locationUpdateTime,
          }),
          row.id,
        )
      }
    },
  },
  {
    version: 9,
    name: '007_sync_conflict',
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS sync_conflict (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL DEFAULT '',
        detected_at INTEGER NOT NULL,
        entity TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        local_value TEXT,
        remote_value TEXT,
        winner_hlc TEXT NOT NULL,
        loser_hlc TEXT NOT NULL,
        resolved_value TEXT NOT NULL
      )`)
      db.exec('CREATE INDEX IF NOT EXISTS idx_sync_conflict_time ON sync_conflict(detected_at)')
    },
  },
  {
    version: 10,
    name: '008_builtin_playlists',
    up: (db) => {
      // 新建数据库时也需要默认/我喜欢/临时列表行，否则 playlist_item 的外键会失败。
      const now = Date.now()
      const insert = db.prepare(
        "INSERT OR IGNORE INTO playlist (id, name, kind, created_at, updated_at, revision, meta_json, position) VALUES (?, ?, 'system', ?, ?, 0, '{}', 0)",
      )
      for (const id of [LIST_IDS.DEFAULT, LIST_IDS.LOVE, LIST_IDS.TEMP]) insert.run(id, id, now, now)
    },
  },
  {
    version: SCHEMA_VERSION,
    name: '009_source_name_real',
    up: (db) => {
      // 旧版本默认用别名（小蜗/小枸/小秋…），这里一次性改为平台真实名称。
      db.prepare('UPDATE setting SET value_json = ?, updated_at = ? WHERE key = ? AND value_json = ?')
        .run(JSON.stringify('real'), Date.now(), 'common.sourceNameType', JSON.stringify('alias'))
    },
  },
]

export interface RunMigrationsOptions {
  /** 提供后会在迁移前备份数据库文件。 */
  filePath?: string
  /** 仅用于测试：覆盖迁移列表。 */
  migrations?: SqliteMigration[]
}

export interface MigrationResult {
  fromVersion: number
  toVersion: number
  applied: number[]
  backupPath: string | null
}

const sidecarSuffixes = ['-wal', '-shm'] as const

export const createBackup = (db: Database.Database, filePath: string): string | null => {
  if (!fs.existsSync(filePath)) return null
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  if (fs.statSync(filePath).size === 0) return null

  const backupPath = `${filePath}.bak.${Date.now()}`
  fs.copyFileSync(filePath, backupPath)
  for (const suffix of sidecarSuffixes) {
    const source = `${filePath}${suffix}`
    if (fs.existsSync(source)) fs.copyFileSync(source, `${backupPath}${suffix}`)
  }
  return backupPath
}

export const restoreBackup = (backupPath: string, filePath: string): void => {
  fs.copyFileSync(backupPath, filePath)
  for (const suffix of sidecarSuffixes) {
    const sidecar = `${filePath}${suffix}`
    if (fs.existsSync(sidecar)) fs.rmSync(sidecar)
  }
}

export const runMigrations = (
  db: Database.Database,
  options: RunMigrationsOptions = {},
): MigrationResult => {
  const migrations = [...(options.migrations ?? MIGRATIONS)].sort((a, b) => a.version - b.version)
  const targetVersion = migrations.at(-1)?.version ?? 0
  const fromVersion = getUserVersion(db)

  if (fromVersion > targetVersion) {
    throw new Error(`Database schema is newer than migrations: ${fromVersion}`)
  }

  const pending = migrations.filter(migration => migration.version > fromVersion)
  const backupPath = pending.length && options.filePath ? createBackup(db, options.filePath) : null
  const applied: number[] = []
  let currentMigrationName = ''

  try {
    db.transaction(() => {
      for (const migration of pending) {
        currentMigrationName = migration.name
        migration.up(db)
        db.exec(`PRAGMA user_version = ${migration.version}`)
        applied.push(migration.version)
      }

      const integrity = checkIntegrity(db)
      if (integrity !== 'ok') throw new Error(`Integrity check failed: ${integrity}`)
      const schema = checkSchema(db)
      if (!schema.ok) throw new Error(`Schema incomplete: ${schema.missing.join(', ')}`)
    })()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (currentMigrationName) throw new Error(`Migration ${currentMigrationName} failed: ${message}`)
    throw err
  }

  return {
    fromVersion,
    toVersion: getUserVersion(db),
    applied,
    backupPath,
  }
}
