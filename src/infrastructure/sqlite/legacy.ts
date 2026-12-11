// v2 → v3 旧数据导入与导出：只读旧库/JSON，导入新库，导出完整数据库文件。

import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { LIST_IDS } from '@common/constants'
import type { SqliteKysely } from './kysely'
import { createRepositories } from './repositories'
import { SettingValueSchema, importMissingSettings, type JsonValue, type SqliteSettingsStore } from './settings'

interface LegacyListRow {
  id: string
  name: string
  position: number
  source?: string | null
  sourceListId?: string | null
  locationUpdateTime?: number | null
}

interface LegacyMusicRow {
  id: string
  listId: string
  name: string
  singer: string
  source: string
  interval: string | null
  meta: string
}

interface LegacyOrderRow {
  listId: string
  musicInfoId: string
  order: number
}

interface LegacyLyricRow {
  id: string
  source: string
  type: string
  text: string
}

interface LegacyDownloadRow {
  id: string
  isComplate: number
  status: string
  progress_downloaded: number
  progress_total: number
  quality: string
  fileName: string
  filePath: string
  musicInfo: string
}

export interface LegacySnapshot {
  lists: LegacyListRow[]
  music: LegacyMusicRow[]
  orders: LegacyOrderRow[]
  lyrics: LegacyLyricRow[]
  downloads: LegacyDownloadRow[]
}

export interface LegacyImportSummary {
  playlists: number
  tracks: number
  playlistItems: number
  lyrics: number
  downloads: number
}

const hasTable = (db: Database.Database, name: string): boolean => {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name))
}

const selectAll = <T>(db: Database.Database, table: string, columns: string, orderBy?: string): T[] => {
  if (!hasTable(db, table)) return []
  const sql = `SELECT ${columns} FROM "${table}"${orderBy ? ` ORDER BY ${orderBy}` : ''}`
  return db.prepare(sql).all() as T[]
}

/** 只读打开 v2 数据库，源文件不会被修改。 */
export const readLegacySnapshot = (filePath: string): LegacySnapshot => {
  const db = new Database(filePath, { readonly: true, fileMustExist: true })
  try {
    return {
      lists: selectAll<LegacyListRow>(db, 'my_list', 'id, name, source, sourceListId, position, locationUpdateTime', 'position'),
      music: selectAll<LegacyMusicRow>(db, 'my_list_music_info', 'id, listId, name, singer, source, interval, meta'),
      orders: selectAll<LegacyOrderRow>(db, 'my_list_music_info_order', 'listId, musicInfoId, "order"'),
      lyrics: selectAll<LegacyLyricRow>(db, 'lyric', 'id, source, type, text'),
      downloads: selectAll<LegacyDownloadRow>(
        db,
        'download_list',
        'id, isComplate, status, progress_downloaded, progress_total, quality, fileName, filePath, musicInfo',
      ),
    }
  } finally {
    db.close()
  }
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 将 "mm:ss" / "hh:mm:ss" / 秒数转换为毫秒。 */
export const parseLegacyInterval = (interval: string | null | undefined): number => {
  if (interval == null) return 0
  const text = interval.trim()
  if (!text) return 0
  if (!text.includes(':')) {
    const seconds = Number(text)
    return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : 0
  }
  const parts = text.split(':').map(part => Number(part))
  if (parts.some(part => !Number.isFinite(part))) return 0
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + part
  return Math.max(0, Math.round(seconds * 1000))
}

const playlistKind = (id: string): string => {
  if (id === LIST_IDS.DEFAULT) return 'default'
  if (id === LIST_IDS.LOVE) return 'love'
  if (id === LIST_IDS.TEMP) return 'temp'
  return 'user'
}

const trackFromMusic = (row: LegacyMusicRow) => {
  const meta = isRecord(parseJson(row.meta)) ? parseJson(row.meta) as Record<string, unknown> : {}
  return {
    id: row.id,
    title: row.name,
    artistKey: row.singer,
    album: typeof meta.albumName === 'string' ? meta.albumName : null,
    durationMs: parseLegacyInterval(row.interval),
  }
}

const trackFromDownload = (musicInfo: Record<string, unknown>, fallbackId: string) => {
  const meta = isRecord(musicInfo.meta) ? musicInfo.meta : {}
  return {
    id: typeof musicInfo.id === 'string' ? musicInfo.id : fallbackId,
    title: typeof musicInfo.name === 'string' ? musicInfo.name : fallbackId,
    artistKey: typeof musicInfo.singer === 'string' ? musicInfo.singer : '',
    album: typeof meta.albumName === 'string' ? meta.albumName : null,
    durationMs: parseLegacyInterval(typeof musicInfo.interval === 'string' ? musicInfo.interval : null),
  }
}

const decodeLyricText = (text: string): string => {
  try {
    return Buffer.from(text, 'base64').toString('utf8')
  } catch {
    return text
  }
}

/**
 * 将旧库快照导入 v3 数据库；整个导入在一个事务中执行。
 */
export const importLegacySnapshot = async(
  db: SqliteKysely,
  snapshot: LegacySnapshot,
  now = Date.now(),
): Promise<LegacyImportSummary> => {
  const summary: LegacyImportSummary = {
    playlists: 0,
    tracks: 0,
    playlistItems: 0,
    lyrics: 0,
    downloads: 0,
  }

  const listInfo = new Map(snapshot.lists.map(list => [list.id, list]))
  const playlistIds = new Set<string>(snapshot.lists.map(list => list.id))
  for (const row of snapshot.music) playlistIds.add(row.listId)

  const orderMap = new Map(snapshot.orders.map(row => [`${row.listId}\u0000${row.musicInfoId}`, row.order]))
  const trackIds = new Set<string>()

  await db.transaction().execute(async(trx) => {
    const repos = createRepositories(trx)

    for (const id of playlistIds) {
      const info = listInfo.get(id)
      const kind = playlistKind(id)
      if (kind === 'user') {
        await repos.playlists.saveUserLists([{
          id,
          name: info?.name ?? id,
          source: info?.source ?? undefined,
          sourceListId: info?.sourceListId ?? undefined,
          locationUpdateTime: info?.locationUpdateTime ?? undefined,
          position: info?.position ?? 0,
        }], false, now)
      } else {
        await repos.playlists.create({ id, name: info?.name ?? id, kind }, now)
      }
      summary.playlists += 1
    }

    const playlistPositions = new Map<string, number>()
    for (const row of snapshot.music) {
      if (!trackIds.has(row.id)) {
        await repos.tracks.upsert(trackFromMusic(row), now)
        trackIds.add(row.id)
        summary.tracks += 1
      }
      const fallbackOrder = playlistPositions.get(row.listId) ?? 0
      const order = orderMap.get(`${row.listId}\u0000${row.id}`) ?? fallbackOrder
      playlistPositions.set(row.listId, fallbackOrder + 1)
      await repos.playlists.addItem(row.listId, row.id, order, now)
      summary.playlistItems += 1
    }

    // 旧歌词按 (歌曲 id, source) 聚合成一份 JSON payload。
    const lyricGroups = new Map<string, { trackId: string, providerId: string, payload: Record<string, string> }>()
    for (const row of snapshot.lyrics) {
      const key = `${row.id}\u0000${row.source}`
      let group = lyricGroups.get(key)
      if (!group) {
        group = { trackId: row.id, providerId: row.source, payload: {} }
        lyricGroups.set(key, group)
      }
      group.payload[row.type] = decodeLyricText(row.text)
    }
    for (const group of lyricGroups.values()) {
      await repos.cache.setLyric({
        trackId: group.trackId,
        providerId: group.providerId,
        payload: JSON.stringify(group.payload),
        fetchedAt: now,
      })
      summary.lyrics += 1
    }

    for (const [index, row] of snapshot.downloads.entries()) {
      const parsed = parseJson(row.musicInfo)
      if (!isRecord(parsed)) continue
      const track = trackFromDownload(parsed, row.id)
      if (!trackIds.has(track.id)) {
        await repos.tracks.upsert(track, now)
        trackIds.add(track.id)
        summary.tracks += 1
      }
      const progress = row.progress_total > 0
        ? Math.min(100, Math.max(0, Math.round(row.progress_downloaded / row.progress_total * 100)))
        : 0
      const values = {
        id: row.id,
        track_id: track.id,
        status: row.isComplate === 1 ? 'completed' : row.status,
        file_path: row.filePath || null,
        quality: row.quality,
        progress,
        updated_at: now,
        is_complete: row.isComplate === 1 ? 1 : 0,
        status_text: '',
        downloaded: row.progress_downloaded,
        total: row.progress_total,
        url: '',
        ext: '',
        file_name: row.fileName,
        music_info_json: row.musicInfo,
        position: index,
      }
      await trx.insertInto('download')
        .values(values)
        .onConflict(oc => oc.column('id').doUpdateSet(values))
        .execute()
      summary.downloads += 1
    }
  })

  return summary
}

/** 从 config_v2.json 文本中读取 flat 设置对象。 */
export const readLegacySettings = (jsonText: string): Record<string, JsonValue> => {
  const parsed = parseJson(jsonText)
  if (!isRecord(parsed) || !isRecord(parsed.setting)) return {}

  const result: Record<string, JsonValue> = {}
  for (const [key, value] of Object.entries(parsed.setting)) {
    const checked = SettingValueSchema.safeParse(value)
    if (checked.success) result[key] = checked.data
  }
  return result
}

export const importLegacySettings = async(
  store: SqliteSettingsStore,
  jsonText: string,
): Promise<number> => {
  return await importMissingSettings(store, readLegacySettings(jsonText))
}

/** 导出完整数据库文件；导出前 checkpoint，保证主文件包含全部数据。 */
export const exportDatabaseFile = (db: Database.Database, sourcePath: string, targetPath: string): void => {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(sourcePath, targetPath)
}
