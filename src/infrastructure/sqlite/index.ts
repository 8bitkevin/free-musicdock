export {
  openSqliteDatabase,
  openReadonlySqliteDatabase,
  checkIntegrity,
  checkSchema,
  getUserVersion,
  type OpenSqliteDatabaseOptions,
  type OpenedSqliteDatabase,
  type SchemaCheckResult,
} from './database'
export {
  MIGRATIONS,
  createBackup,
  restoreBackup,
  runMigrations,
  type MigrationResult,
  type RunMigrationsOptions,
  type SqliteMigration,
} from './migrate'
export {
  PRAGMAS,
  REQUIRED_INDEXES,
  REQUIRED_TABLES,
  SCHEMA_STATEMENTS,
  SCHEMA_VERSION,
} from './schema'
export { createKysely, type SqliteKysely } from './kysely'
export {
  SqliteSettingsStore,
  SettingsSnapshotSchema,
  SettingValueSchema,
  importMissingSettings,
  redactSensitiveSettings,
  SENSITIVE_SETTING_KEYS,
  type JsonValue,
  type SecretCodec,
  type SqliteSettingsStoreOptions,
} from './settings'
export { createRepositories, type Repositories } from './repositories'
export type {
  SqliteDatabase,
  TrackTable,
  TrackSourceTable,
  PlaylistTable,
  PlaylistItemTable,
  PlayHistoryTable,
  StreamCacheTable,
  LyricCacheTable,
  DownloadTable,
  SettingTable,
  SyncOplogTable,
} from './db-types'
export {
  readLegacySnapshot,
  importLegacySnapshot,
  readLegacySettings,
  importLegacySettings,
  parseLegacyInterval,
  exportDatabaseFile,
  type LegacySnapshot,
  type LegacyImportSummary,
} from './legacy'
