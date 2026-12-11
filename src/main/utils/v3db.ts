// Main 进程的 v3 数据库初始化与自动迁移编排。
// 策略：首次检测到 v2 库时先备份，再在同一文件上追加 v3 表并导入旧数据/设置；
// v2 表保持不动，失败时回退到 JSON Store 读写。

import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { safeStorage } from 'electron'
import {
  createKysely,
  exportDatabaseFile,
  importLegacySettings,
  importLegacySnapshot,
  openSqliteDatabase,
  readLegacySnapshot,
  runMigrations,
  SqliteSettingsStore,
  type OpenedSqliteDatabase,
  type SqliteKysely,
} from '@root/infrastructure/sqlite'

const IMPORT_MARKER = '__meta.v3ImportedAt'
const secretCodec = {
  encrypt(value: string): string {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('System secure storage is unavailable')
    return safeStorage.encryptString(value).toString('base64')
  },
  decrypt(value: string): string {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('System secure storage is unavailable')
    return safeStorage.decryptString(Buffer.from(value, 'base64'))
  },
}

let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null
let settingsStore: SqliteSettingsStore | null = null
let databasePath = ''
let initialized = false

const resolveNativeBinding = (): string | undefined => {
  const candidate = path.join(__dirname, '../node_modules/better-sqlite3/build/Release/better_sqlite3.node')
  return fs.existsSync(candidate) ? candidate : undefined
}

const checkNeedsImport = (filePath: string): boolean => {
  if (!fs.existsSync(filePath)) return false
  const probe = new Database(filePath, { readonly: true, fileMustExist: true })
  try {
    const hasSetting = Boolean(probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'setting'").get())
    if (hasSetting) {
      const marker = probe.prepare('SELECT value_json FROM setting WHERE key = ?').get(IMPORT_MARKER)
      if (marker) return false
    }
    return Boolean(probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'db_info'").get())
  } finally {
    probe.close()
  }
}

const backupDatabase = (filePath: string): string => {
  const backupPath = `${filePath}.v2.bak.${Date.now()}`
  fs.copyFileSync(filePath, backupPath)
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${filePath}${suffix}`
    if (fs.existsSync(sidecar)) fs.copyFileSync(sidecar, `${backupPath}${suffix}`)
  }
  return backupPath
}

export const initV3Database = async(dataPath: string): Promise<void> => {
  if (initialized) return

  databasePath = path.join(dataPath, 'free-musicdock.db')
  const settingsPath = path.join(dataPath, 'config_v2.json')
  const needsImport = checkNeedsImport(databasePath)

  if (needsImport) backupDatabase(databasePath)

  const nativeBinding = resolveNativeBinding()
  try {
    // 先打开连接但不自动建表，由迁移 runner 负责备份、增量升级与完整性校验。
    opened = openSqliteDatabase({ filePath: databasePath, nativeBinding, autoInit: false })
    runMigrations(opened.db, { filePath: databasePath })
  } catch (err) {
    try {
      opened?.close()
    } catch {}
    opened = null
    throw err
  }
  kysely = createKysely(opened.db)
  settingsStore = new SqliteSettingsStore(kysely, { secretCodec })

  if (!needsImport) {
    initialized = true
    return
  }

  try {
    const snapshot = readLegacySnapshot(databasePath)
    await importLegacySnapshot(kysely, snapshot)
    if (fs.existsSync(settingsPath)) {
      await importLegacySettings(settingsStore, fs.readFileSync(settingsPath, 'utf8'))
    }
    await settingsStore.setMany({ [IMPORT_MARKER]: Date.now() })
    await settingsStore.flush()
  } catch (err) {
    // 导入失败时不写标记，下次启动会重试；同时释放 v3 连接以回退 JSON Store。
    await settingsStore.flush().catch(() => {})
    try {
      await kysely.destroy()
    } catch {}
    try {
      opened.close()
    } catch {}
    opened = null
    kysely = null
    settingsStore = null
    throw err
  }
  initialized = true
}

export const isV3DatabaseReady = (): boolean => settingsStore != null

export const getV3Kysely = (): SqliteKysely | null => kysely

export const getSettingsStore = (): SqliteSettingsStore | null => settingsStore

export const flushSettings = async(): Promise<void> => {
  await settingsStore?.flush()
}

export const exportV3Database = (targetPath: string): string => {
  if (!opened) throw new Error('v3 database is not initialized')
  exportDatabaseFile(opened.db, databasePath, targetPath)
  return targetPath
}
