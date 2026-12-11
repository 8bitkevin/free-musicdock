import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkIntegrity,
  checkSchema,
  getUserVersion,
  openSqliteDatabase,
  SCHEMA_VERSION,
  type OpenedSqliteDatabase,
} from '../../src/infrastructure/sqlite'

let root: string
let databasePath: string
let opened: OpenedSqliteDatabase | null = null

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-sqlite-'))
  databasePath = path.join(root, 'free-musicdock.db')
})

afterEach(() => {
  opened?.close()
  opened = null
  rmSync(root, { recursive: true, force: true })
})

describe('sqlite schema v3', () => {
  it('空库初始化成功并通过完整性校验', () => {
    opened = openSqliteDatabase({ filePath: databasePath })
    const db = opened.db

    expect(opened.created).toBe(true)
    expect(getUserVersion(db)).toBe(SCHEMA_VERSION)
    expect(checkIntegrity(db)).toBe('ok')
    expect(checkSchema(db)).toEqual({ ok: true, missing: [] })

    const journalMode = db.pragma('journal_mode', { simple: true }) as string
    expect(journalMode.toLowerCase()).toBe('wal')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)

    const names = (db.prepare(
      "SELECT name FROM sqlite_master WHERE type IN ('table', 'index')",
    ).all() as Array<{ name: string }>).map(row => row.name)
    expect(names).toEqual(expect.arrayContaining([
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
      'idx_track_artist',
      'idx_track_title',
      'idx_playlist_item_order',
      'idx_stream_cache_expiry',
    ]))
  })

  it('重复打开已有库保持幂等', () => {
    opened = openSqliteDatabase({ filePath: databasePath })
    opened.close()
    opened = null

    opened = openSqliteDatabase({ filePath: databasePath })
    expect(opened.created).toBe(false)
    expect(getUserVersion(opened.db)).toBe(SCHEMA_VERSION)
    expect(checkIntegrity(opened.db)).toBe('ok')
  })

  it('启用外键约束并级联删除', () => {
    opened = openSqliteDatabase({ filePath: databasePath })
    const db = opened.db
    const now = Date.now()

    db.prepare('INSERT INTO track (id, title, artist_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('t1', 'Song', 'artist', now, now)
    db.prepare('INSERT INTO playlist (id, name, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('p1', 'List', 'user', now, now)
    db.prepare('INSERT INTO playlist_item (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)')
      .run('p1', 't1', 1, now)

    expect(() => {
      db.prepare('INSERT INTO playlist_item (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)')
        .run('p1', 'missing-track', 2, now)
    }).toThrow()

    db.prepare('DELETE FROM track WHERE id = ?').run('t1')
    expect((db.prepare('SELECT COUNT(*) AS count FROM playlist_item').get() as { count: number }).count).toBe(0)
  })

  it('拒绝不支持的 schema 版本', () => {
    opened = openSqliteDatabase({ filePath: databasePath })
    opened.db.exec('PRAGMA user_version = 2')
    opened.close()
    opened = null

    expect(() => openSqliteDatabase({ filePath: databasePath })).toThrow('Unsupported schema version: 2')
  })
})
