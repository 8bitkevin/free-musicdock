// 诊断与可观测性：快照类型、导出参数校验与脱敏工具。
// 保持纯净，不依赖 Electron / Node / DOM，可被 Main、Renderer 与单测共用。

import { z } from 'zod'

export const DIAGNOSTICS_BUNDLE_VERSION = 1

export type DiagnosticsSourceStatus = 'healthy' | 'degraded' | 'down'

export interface DiagnosticsSourceHealth {
  providerId: string
  status: DiagnosticsSourceStatus
  successRate: number
  p95LatencyMs: number
  consecutiveFailures: number
  lastErrorCode: string | null
}

export const diagnosticsSourceHealthSchema = z.object({
  providerId: z.string().min(1).max(64),
  status: z.enum(['healthy', 'degraded', 'down']),
  successRate: z.number().min(0).max(1),
  p95LatencyMs: z.number().min(0),
  consecutiveFailures: z.number().int().min(0),
  lastErrorCode: z.string().max(64).nullable(),
})

export const diagnosticsExportSchema = z.object({
  sources: z.array(diagnosticsSourceHealthSchema).max(100),
})

export type DiagnosticsExportParams = z.infer<typeof diagnosticsExportSchema>

export interface DiagnosticsAppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  locale: string
  packaged: boolean
}

export interface DiagnosticsDatabaseInfo {
  ready: boolean
  schemaVersion: number
  sizeBytes: number
  integrity: 'ok' | 'error' | 'unknown'
  counts: Record<string, number>
  error: string | null
}

export type DiagnosticsErrorLevel = 'error' | 'warn'

export interface DiagnosticsErrorEntry {
  at: string
  level: DiagnosticsErrorLevel
  message: string
}

export interface DiagnosticsSyncConflict {
  entity: string
  entityId: string
  detectedAt: number
  winnerHlc: string
  loserHlc: string
}

export interface DiagnosticsSyncInfo {
  conflictCount: number
  recentConflicts: DiagnosticsSyncConflict[]
}

export interface DiagnosticsCrashInfo {
  enabled: boolean
  lastCrashAt: string | null
  lastCrashId: string | null
}

export interface DiagnosticsSnapshot {
  generatedAt: string
  app: DiagnosticsAppInfo
  database: DiagnosticsDatabaseInfo
  sources: DiagnosticsSourceHealth[]
  recentErrors: DiagnosticsErrorEntry[]
  sync: DiagnosticsSyncInfo
  crashReporting: DiagnosticsCrashInfo
}

export interface DiagnosticsBundle extends DiagnosticsSnapshot {
  bundleVersion: number
  privacy: string
}

export interface DiagnosticsExportResult {
  canceled: boolean
  path?: string
}

const HOME_PATTERNS: RegExp[] = [
  /(\/Users\/[^/\s"'`]+)/g,
  /(\/home\/[^/\s"'`]+)/g,
  /([A-Za-z]:\\Users\\[^\\\s"'`]+)/g,
]

/**
 * 诊断文本脱敏：去掉用户主目录、URL 凭据、token/密码与邮箱。
 * 只做保守替换，保证导出包不包含常见隐私数据。
 */
export const redactDiagnosticText = (text: string, homeDir?: string): string => {
  let result = text
  if (homeDir) result = result.split(homeDir).join('<user-home>')
  for (const pattern of HOME_PATTERNS) result = result.replace(pattern, '<user-home>')
  result = result.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1<redacted>@')
  result = result.replace(/\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b/g, '<email>')
  result = result.replace(/\b(authorization)\b(\s*[:=]\s*).+$/gim, '$1$2<redacted>')
  result = result.replace(
    /\b(token|access[_-]?token|refresh[_-]?token|password|passwd|secret|api[_-]?key)\b(["']?\s*[:=]\s*["']?)([^\s,;"']+)/gi,
    '$1$2<redacted>',
  )
  return result
}

export const truncateDiagnosticText = (text: string, maxLength = 500): string => {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}…`
}

export const createDiagnosticsBundle = (snapshot: DiagnosticsSnapshot): DiagnosticsBundle => ({
  bundleVersion: DIAGNOSTICS_BUNDLE_VERSION,
  generatedAt: snapshot.generatedAt,
  app: snapshot.app,
  database: snapshot.database,
  sources: snapshot.sources,
  recentErrors: snapshot.recentErrors,
  sync: snapshot.sync,
  crashReporting: snapshot.crashReporting,
  privacy: '已移除用户目录、token、密码、URL 凭据与邮箱；不含歌曲、歌词与设置原文。',
})

const pad = (value: number, size = 2): string => String(value).padStart(size, '0')

export const buildDiagnosticsFileName = (version: string, date: Date): string => {
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('')
  return `free-musicdock-diagnostics-${version}-${stamp}.json`
}
