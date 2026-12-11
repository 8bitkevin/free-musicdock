// 诊断与可观测性：收集版本、数据库、最近错误、同步冲突与崩溃上报状态，
// 并支持导出脱敏后的诊断包。崩溃上报默认关闭，开启后也只在本机收集、不上传。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { app, crashReporter, dialog } from 'electron'
import log from 'electron-log/node'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { mainHandle } from '@common/mainIpc'
import {
  buildDiagnosticsFileName,
  createDiagnosticsBundle,
  redactDiagnosticText,
  truncateDiagnosticText,
  type DiagnosticsCrashInfo,
  type DiagnosticsDatabaseInfo,
  type DiagnosticsErrorEntry,
  type DiagnosticsExportParams,
  type DiagnosticsExportResult,
  type DiagnosticsSnapshot,
  type DiagnosticsSourceHealth,
  type DiagnosticsSyncInfo,
} from '@shared/diagnostics'

const COUNT_TABLES = [
  'track',
  'playlist',
  'playlist_item',
  'play_history',
  'download',
  'sync_oplog',
  'sync_conflict',
  'dislike',
  'music_other_source',
] as const

const CONFLICT_LIMIT = 20
const ERROR_LIMIT = 20
const LOG_TAIL_BYTES = 256 * 1024

const emptySync = (): DiagnosticsSyncInfo => ({ conflictCount: 0, recentConflicts: [] })

const emptyDatabase = (error: string | null = null): DiagnosticsDatabaseInfo => ({
  ready: false,
  schemaVersion: 0,
  sizeBytes: 0,
  integrity: 'unknown',
  counts: {},
  error,
})

const resolveNativeBinding = (): string | undefined => {
  const candidate = path.join(__dirname, '../node_modules/better-sqlite3/build/Release/better_sqlite3.node')
  return fs.existsSync(candidate) ? candidate : undefined
}

const safeString = (value: unknown): string => typeof value === 'string' ? value : ''

const collectDatabase = (): { info: DiagnosticsDatabaseInfo, sync: DiagnosticsSyncInfo } => {
  const filePath = path.join(global.fmdDataPath, 'free-musicdock.db')
  if (!fs.existsSync(filePath)) return { info: emptyDatabase('数据库文件不存在'), sync: emptySync() }

  let db: Database.Database | null = null
  try {
    const nativeBinding = resolveNativeBinding()
    db = new Database(filePath, {
      readonly: true,
      fileMustExist: true,
      ...(nativeBinding == null ? {} : { nativeBinding }),
    })
    const schemaVersion = Number(db.pragma('user_version', { simple: true }) ?? 0)
    const integrity = db.pragma('integrity_check', { simple: true }) === 'ok' ? 'ok' : 'error'

    const tableRows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    const tables = new Set(tableRows.map(row => row.name))
    const counts: Record<string, number> = {}
    for (const table of COUNT_TABLES) {
      if (!tables.has(table)) continue
      const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count?: number } | undefined
      counts[table] = Number(row?.count ?? 0)
    }

    let recentConflicts: DiagnosticsSyncInfo['recentConflicts'] = []
    if (tables.has('sync_conflict')) {
      const conflicts = db.prepare(
        `SELECT entity, entity_id, detected_at, winner_hlc, loser_hlc
         FROM sync_conflict ORDER BY detected_at DESC LIMIT ?`,
      ).all(CONFLICT_LIMIT) as Array<Record<string, unknown>>
      recentConflicts = conflicts.map(row => ({
        entity: safeString(row.entity),
        entityId: safeString(row.entity_id),
        detectedAt: Number(row.detected_at ?? 0),
        winnerHlc: safeString(row.winner_hlc),
        loserHlc: safeString(row.loser_hlc),
      }))
    }

    return {
      info: {
        ready: true,
        schemaVersion,
        sizeBytes: fs.statSync(filePath).size,
        integrity,
        counts,
        error: null,
      },
      sync: {
        conflictCount: counts.sync_conflict ?? 0,
        recentConflicts,
      },
    }
  } catch (err) {
    const message = redactDiagnosticText(err instanceof Error ? err.message : String(err), os.homedir())
    return { info: emptyDatabase(message), sync: emptySync() }
  } finally {
    try {
      db?.close()
    } catch {}
  }
}

const readLogTail = (): string[] => {
  try {
    const file = log.transports.file.getFile()
    if (!file.path || !fs.existsSync(file.path)) return []
    const stat = fs.statSync(file.path)
    const start = Math.max(0, stat.size - LOG_TAIL_BYTES)
    const length = stat.size - start
    if (length <= 0) return []
    const buffer = Buffer.alloc(length)
    const fd = fs.openSync(file.path, 'r')
    try {
      fs.readSync(fd, buffer, 0, length, start)
    } finally {
      fs.closeSync(fd)
    }
    return buffer.toString('utf8').split(/\r?\n/)
  } catch {
    return []
  }
}

const collectRecentErrors = (): DiagnosticsErrorEntry[] => {
  const homeDir = os.homedir()
  const lines = readLogTail()
  const entries: DiagnosticsErrorEntry[] = []
  for (let index = lines.length - 1; index >= 0 && entries.length < ERROR_LIMIT; index -= 1) {
    const line = lines[index]
    if (!line) continue
    const match = /^\[([^\]]+)\]\s+\[(error|warn)\]\s*(.*)$/i.exec(line)
    if (!match) continue
    entries.push({
      at: match[1] ?? '',
      level: (match[2] ?? 'error').toLowerCase() as DiagnosticsErrorEntry['level'],
      message: truncateDiagnosticText(redactDiagnosticText(match[3] ?? '', homeDir)),
    })
  }
  return entries
}

const collectCrashInfo = (): DiagnosticsCrashInfo => {
  const enabled = global.fmd.appSetting['diagnostics.crashReport'] === true
  const report = enabled ? crashReporter.getLastCrashReport() : null
  return {
    enabled,
    lastCrashAt: report ? new Date(report.date).toISOString() : null,
    lastCrashId: report?.id ?? null,
  }
}

const collectSnapshot = (sources: DiagnosticsSourceHealth[]): DiagnosticsSnapshot => {
  const { info, sync } = collectDatabase()
  return {
    generatedAt: new Date().toISOString(),
    app: {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron ?? '',
      chrome: process.versions.chrome ?? '',
      node: process.versions.node ?? '',
      platform: process.platform,
      arch: process.arch,
      locale: app.getLocale(),
      packaged: app.isPackaged,
    },
    database: info,
    sources,
    recentErrors: collectRecentErrors(),
    sync,
    crashReporting: collectCrashInfo(),
  }
}

let crashReporterStarted = false

const applyCrashReporting = (): void => {
  if (crashReporterStarted || global.fmd.appSetting['diagnostics.crashReport'] !== true) return
  // 只在本机收集崩溃转储，不上传；需要上传时由后续版本显式配置 submitURL。
  crashReporter.start({
    productName: 'Free MusicDock',
    uploadToServer: false,
    compress: true,
  })
  crashReporterStarted = true
}

const exportDiagnostics = async(params: DiagnosticsExportParams): Promise<DiagnosticsExportResult> => {
  const snapshot = collectSnapshot(params.sources)
  const result = await dialog.showSaveDialog({
    defaultPath: path.join(app.getPath('downloads'), buildDiagnosticsFileName(app.getVersion(), new Date())),
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePath) return { canceled: true }
  await fs.promises.writeFile(result.filePath, JSON.stringify(createDiagnosticsBundle(snapshot), null, 2), 'utf8')
  return { canceled: false, path: result.filePath }
}

export default () => {
  applyCrashReporting()
  global.fmd.event_app.on('updated_config', (keys) => {
    if (keys.includes('diagnostics.crashReport')) applyCrashReporting()
  })

  mainHandle(WIN_MAIN_RENDERER_EVENT_NAME.diagnostics_get, async() => collectSnapshot([]))
  mainHandle<DiagnosticsExportParams, DiagnosticsExportResult>(
    WIN_MAIN_RENDERER_EVENT_NAME.diagnostics_export,
    ({ params }) => exportDiagnostics(params),
  )
}
