// SQLite schema v3：规范化业务表，去除 meta JSON 依赖。
// 该文件只包含纯 SQL 常量，便于迁移 runner 与测试复用。

export const SCHEMA_VERSION = 11

export const PRAGMAS = [
  'journal_mode = WAL',
  'foreign_keys = ON',
  'busy_timeout = 5000',
  'synchronous = NORMAL',
] as const

export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS track (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist_key TEXT NOT NULL,
    album TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    isrc TEXT,
    music_info_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  'CREATE INDEX IF NOT EXISTS idx_track_artist ON track(artist_key);',
  'CREATE INDEX IF NOT EXISTS idx_track_title ON track(title);',

  `CREATE TABLE IF NOT EXISTS track_source (
    track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
    provider_id TEXT NOT NULL,
    provider_track_id TEXT NOT NULL,
    quality_mask INTEGER NOT NULL DEFAULT 0,
    last_seen_at INTEGER NOT NULL,
    PRIMARY KEY (track_id, provider_id)
  );`,

  `CREATE TABLE IF NOT EXISTS playlist (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    meta_json TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS playlist_item (
    playlist_id TEXT NOT NULL REFERENCES playlist(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (playlist_id, track_id)
  );`,
  'CREATE INDEX IF NOT EXISTS idx_playlist_item_order ON playlist_item(playlist_id, position);',

  `CREATE TABLE IF NOT EXISTS play_history (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
    played_at INTEGER NOT NULL,
    source_provider TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS stream_cache (
    track_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    quality TEXT NOT NULL,
    url TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (track_id, provider_id, quality)
  );`,
  'CREATE INDEX IF NOT EXISTS idx_stream_cache_expiry ON stream_cache(expires_at);',

  `CREATE TABLE IF NOT EXISTS lyric_cache (
    track_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    PRIMARY KEY (track_id, provider_id)
  );`,

  `CREATE TABLE IF NOT EXISTS download (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL,
    status TEXT NOT NULL,
    file_path TEXT,
    quality TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    is_complete INTEGER NOT NULL DEFAULT 0,
    status_text TEXT NOT NULL DEFAULT '',
    downloaded INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    url TEXT NOT NULL DEFAULT '',
    ext TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '',
    music_info_json TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS setting (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    hlc TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS sync_oplog (
    device_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    hlc TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    op TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (device_id, seq)
  );`,

  `CREATE TABLE IF NOT EXISTS dislike (
    content TEXT PRIMARY KEY
  );`,

  `CREATE TABLE IF NOT EXISTS music_other_source (
    music_id TEXT NOT NULL,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    singer TEXT NOT NULL,
    source TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL,
    PRIMARY KEY (music_id, id)
  );`,

  `CREATE TABLE IF NOT EXISTS sync_conflict (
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
  );`,
  'CREATE INDEX IF NOT EXISTS idx_sync_conflict_time ON sync_conflict(detected_at);',
] as const

export const REQUIRED_TABLES = [
  'track',
  'track_source',
  'playlist',
  'playlist_item',
  'play_history',
  'stream_cache',
  'lyric_cache',
  'download',
  'setting',
  'sync_oplog',
  'dislike',
  'music_other_source',
  'sync_conflict',
] as const

export const REQUIRED_INDEXES = [
  'idx_track_artist',
  'idx_track_title',
  'idx_playlist_item_order',
  'idx_stream_cache_expiry',
  'idx_sync_conflict_time',
] as const
