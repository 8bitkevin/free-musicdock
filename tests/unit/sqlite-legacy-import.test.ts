import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createKysely,
  createRepositories,
  exportDatabaseFile,
  importLegacySettings,
  importLegacySnapshot,
  openSqliteDatabase,
  parseLegacyInterval,
  readLegacySettings,
  readLegacySnapshot,
  SqliteSettingsStore,
  type OpenedSqliteDatabase,
  type SqliteKysely,
} from '../../src/infrastructure/sqlite'

let root: string
let legacyPath: string
let databasePath: string
let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null

const createLegacyDatabase = (filePath: string) => {
  const db = new Database(filePath)
  db.exec(`
    CREATE TABLE my_list (id TEXT NOT NULL, name TEXT NOT NULL, source TEXT, sourceListId TEXT, position INTEGER NOT NULL, locationUpdateTime INTEGER, PRIMARY KEY(id));
    CREATE TABLE my_list_music_info (id TEXT NOT NULL, listId TEXT NOT NULL, name TEXT NOT NULL, singer TEXT NOT NULL, source TEXT NOT NULL, interval TEXT, meta TEXT NOT NULL, UNIQUE(id, listId));
    CREATE TABLE my_list_music_info_order (listId TEXT NOT NULL, musicInfoId TEXT NOT NULL, "order" INTEGER NOT NULL);
    CREATE TABLE lyric (id TEXT NOT NULL, source TEXT NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL);
    CREATE TABLE download_list (id TEXT NOT NULL, isComplate INTEGER NOT NULL, status TEXT NOT NULL, statusText TEXT NOT NULL, progress_downloaded INTEGER NOT NULL, progress_total INTEGER NOT NULL, url TEXT, quality TEXT NOT NULL, ext TEXT NOT NULL, fileName TEXT NOT NULL, filePath TEXT NOT NULL, musicInfo TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY(id));
  `)

  const insertList = db.prepare('INSERT INTO my_list (id, name, position) VALUES (?, ?, ?)')
  insertList.run('default', 'Default', 0)
  insertList.run('love', 'Love', 1)
  insertList.run('u1', 'User List', 2)

  const insertMusic = db.prepare('INSERT INTO my_list_music_info (id, listId, name, singer, source, interval, meta) VALUES (?, ?, ?, ?, ?, ?, ?)')
  insertMusic.run('kw_1', 'default', 'Song One', 'Artist A', 'kw', '03:05', JSON.stringify({ songId: '1', albumName: 'Album A' }))
  insertMusic.run('tx_2', 'love', 'Song Two', 'Artist B', 'tx', '04:00', JSON.stringify({ songId: '2', albumName: 'Album B' }))
  insertMusic.run('kw_1', 'u1', 'Song One', 'Artist A', 'kw', '03:05', JSON.stringify({ songId: '1', albumName: 'Album A' }))

  const insertOrder = db.prepare('INSERT INTO my_list_music_info_order (listId, musicInfoId, "order") VALUES (?, ?, ?)')
  insertOrder.run('default', 'kw_1', 0)
  insertOrder.run('love', 'tx_2', 0)
  insertOrder.run('u1', 'kw_1', 0)

  const insertLyric = db.prepare('INSERT INTO lyric (id, source, type, text) VALUES (?, ?, ?, ?)')
  insertLyric.run('kw_1', 'kw', 'lyric', Buffer.from('[00:00]hello').toString('base64'))
  insertLyric.run('kw_1', 'kw', 'tlyric', Buffer.from('[00:00]你好').toString('base64'))

  db.prepare('INSERT INTO download_list (id, isComplate, status, statusText, progress_downloaded, progress_total, url, quality, ext, fileName, filePath, musicInfo, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run('d1', 1, 'completed', '', 10, 10, null, '320k', 'mp3', 'Song One.mp3', '/music/Song One.mp3', JSON.stringify({
      id: 'kw_1',
      name: 'Song One',
      singer: 'Artist A',
      interval: '03:05',
      meta: { albumName: 'Album A' },
    }), 0)

  db.close()
}

const fileHash = (filePath: string): string => {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-legacy-'))
  legacyPath = path.join(root, 'free-musicdock.db')
  databasePath = path.join(root, 'v3', 'free-musicdock.db')
  createLegacyDatabase(legacyPath)
})

afterEach(async() => {
  await kysely?.destroy().catch(() => {})
  kysely = null
  try {
    opened?.close()
  } catch {
    // Kysely 可能已关闭底层连接
  }
  opened = null
  rmSync(root, { recursive: true, force: true })
})

describe('parseLegacyInterval', () => {
  it('解析 mm:ss / hh:mm:ss / 秒数', () => {
    expect(parseLegacyInterval('03:05')).toBe(185_000)
    expect(parseLegacyInterval('01:02:03')).toBe(3_723_000)
    expect(parseLegacyInterval('90')).toBe(90_000)
    expect(parseLegacyInterval('')).toBe(0)
    expect(parseLegacyInterval(null)).toBe(0)
  })
})

describe('legacy import', () => {
  it('只读旧库并完整导入 v3', async() => {
    const sourceHash = fileHash(legacyPath)
    const snapshot = readLegacySnapshot(legacyPath)
    expect(snapshot.lists).toHaveLength(3)
    expect(snapshot.music).toHaveLength(3)
    expect(snapshot.lyrics).toHaveLength(2)

    opened = openSqliteDatabase({ filePath: databasePath })
    kysely = createKysely(opened.db)
    const summary = await importLegacySnapshot(kysely, snapshot)
    expect(summary).toEqual({
      playlists: 3,
      tracks: 2,
      playlistItems: 3,
      lyrics: 1,
      downloads: 1,
    })

    const repos = createRepositories(kysely)
    expect(await repos.tracks.get('kw_1')).toMatchObject({
      title: 'Song One',
      artist_key: 'Artist A',
      album: 'Album A',
      duration_ms: 185_000,
    })
    expect((await repos.playlists.listItems('u1')).map(item => item.trackId)).toEqual(['kw_1'])

    const lyric = await repos.cache.getLyric('kw_1', 'kw')
    expect(lyric).toBeTruthy()
    expect(JSON.parse(lyric?.payload ?? '{}')).toEqual({
      lyric: '[00:00]hello',
      tlyric: '[00:00]你好',
    })

    const download = await kysely.selectFrom('download').selectAll().where('id', '=', 'd1').executeTakeFirst()
    expect(download).toMatchObject({
      track_id: 'kw_1',
      status: 'completed',
      quality: '320k',
      progress: 100,
      file_path: '/music/Song One.mp3',
    })

    expect(fileHash(legacyPath)).toBe(sourceHash)
  })

  it('导入设置 JSON 并支持导出数据库文件', async() => {
    opened = openSqliteDatabase({ filePath: databasePath })
    kysely = createKysely(opened.db)
    const store = new SqliteSettingsStore(kysely)
    const settingsText = JSON.stringify({
      version: '2.1.0',
      setting: {
        'common.langId': 'zh-cn',
        'player.volume': 0.8,
        'network.proxy': { host: '127.0.0.1', port: 1080 },
      },
    })

    expect(readLegacySettings(settingsText)).toEqual({
      'common.langId': 'zh-cn',
      'player.volume': 0.8,
      'network.proxy': { host: '127.0.0.1', port: 1080 },
    })
    expect(await importLegacySettings(store, settingsText)).toBe(3)
    expect(await store.loadAll()).toEqual({
      'common.langId': 'zh-cn',
      'player.volume': 0.8,
      'network.proxy': { host: '127.0.0.1', port: 1080 },
    })

    await importLegacySnapshot(kysely, readLegacySnapshot(legacyPath))
    const exportPath = path.join(root, 'export', 'free-musicdock.db')
    exportDatabaseFile(opened.db, databasePath, exportPath)

    const exported = openSqliteDatabase({ filePath: exportPath })
    try {
      expect(exported.created).toBe(false)
      const rows = exported.db.prepare('SELECT COUNT(*) AS count FROM track').get() as { count: number }
      expect(rows.count).toBe(2)
      const exports = exported.db.prepare('SELECT COUNT(*) AS count FROM playlist_item').get() as { count: number }
      expect(exports.count).toBe(3)
    } finally {
      exported.close()
    }
  })
})
