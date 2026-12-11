/**
 * 更新清单校验与版本决策。
 *
 * 纯 Domain：只信任自有 `version.json`，不访问网络、文件或 UI。
 * 清单解析使用显式校验而非额外依赖，便于在不同进程中复用。
 */

import { AppError } from '../error'

export type UpdateChannel = 'stable' | 'beta'

export interface UpdateArtifact {
  url: string
  sha256?: string
  size?: number
}

export interface UpdateHistoryEntry {
  version: string
  desc: string
}

export interface UpdateRollback {
  from: string
  to: string
  reason?: string
}

export interface UpdateManifest {
  version: string
  desc: string
  history: UpdateHistoryEntry[]
  channel: UpdateChannel
  minVersion?: string
  rollback: UpdateRollback | null
  platforms: Record<string, UpdateArtifact>
}

export type UpdateDecisionReason = 'latest' | 'channel' | 'no-artifact'

export type UpdateDecision =
  | { action: 'none', reason: UpdateDecisionReason }
  | { action: 'update', version: string, desc: string, artifact: UpdateArtifact }
  | { action: 'rollback', version: string, reason: string, artifact?: UpdateArtifact }

export interface SelectUpdateOptions {
  currentVersion: string
  channel: UpdateChannel
  /** 例如 `darwin-arm64`、`win32-x64`。 */
  platformKey: string
}

const MAX_URL_LENGTH = 2048
const MAX_VERSION_LENGTH = 64
const MAX_DESC_LENGTH = 20_000
const MAX_HISTORY = 200
const MAX_REASON_LENGTH = 500
const SHA256_PATTERN = /^[a-f0-9]{64}$/i

const invalid = (message: string): AppError => new AppError({
  code: 'INVALID_INPUT',
  message: `invalid update manifest: ${message}`,
})

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const parseArtifact = (value: unknown, key: string): UpdateArtifact => {
  if (!isRecord(value)) throw invalid(`platforms.${key} must be an object`)
  const url = value.url
  if (typeof url !== 'string' || !/^https?:\/\/\S+$/i.test(url) || url.length > MAX_URL_LENGTH) {
    throw invalid(`platforms.${key}.url must be an http(s) URL`)
  }
  const artifact: UpdateArtifact = { url }
  if (value.sha256 !== undefined) {
    if (typeof value.sha256 !== 'string' || !SHA256_PATTERN.test(value.sha256)) {
      throw invalid(`platforms.${key}.sha256 must be a 64-char hex digest`)
    }
    artifact.sha256 = value.sha256.toLowerCase()
  }
  if (value.size !== undefined) {
    if (typeof value.size !== 'number' || !Number.isInteger(value.size) || value.size < 0) {
      throw invalid(`platforms.${key}.size must be a non-negative integer`)
    }
    artifact.size = value.size
  }
  return artifact
}

/** 解析并校验自有更新清单；未知字段会被忽略。 */
export const parseUpdateManifest = (value: unknown): UpdateManifest => {
  if (!isRecord(value)) throw invalid('root must be an object')

  const version = value.version
  if (typeof version !== 'string' || !version.trim() || version.length > MAX_VERSION_LENGTH) {
    throw invalid('version must be a non-empty string')
  }

  const desc = value.desc === undefined ? '' : value.desc
  if (typeof desc !== 'string' || desc.length > MAX_DESC_LENGTH) {
    throw invalid('desc must be a string')
  }

  const historyValue = value.history === undefined ? [] : value.history
  if (!Array.isArray(historyValue) || historyValue.length > MAX_HISTORY) {
    throw invalid(`history must be an array (max ${MAX_HISTORY})`)
  }
  const history: UpdateHistoryEntry[] = historyValue.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.version !== 'string' || !entry.version.trim()) {
      throw invalid(`history[${index}].version must be a non-empty string`)
    }
    if (entry.desc !== undefined && typeof entry.desc !== 'string') {
      throw invalid(`history[${index}].desc must be a string`)
    }
    return { version: entry.version, desc: entry.desc ?? '' }
  })

  const channel = value.channel === undefined ? 'stable' : value.channel
  if (channel !== 'stable' && channel !== 'beta') {
    throw invalid('channel must be stable or beta')
  }

  let minVersion: string | undefined
  if (value.minVersion !== undefined) {
    if (typeof value.minVersion !== 'string' || !value.minVersion.trim() || value.minVersion.length > MAX_VERSION_LENGTH) {
      throw invalid('minVersion must be a non-empty string')
    }
    minVersion = value.minVersion
  }

  let rollback: UpdateRollback | null = null
  if (value.rollback !== undefined && value.rollback !== null) {
    const raw = value.rollback
    if (!isRecord(raw) || typeof raw.from !== 'string' || typeof raw.to !== 'string') {
      throw invalid('rollback must contain from/to strings')
    }
    if (raw.reason !== undefined && (typeof raw.reason !== 'string' || raw.reason.length > MAX_REASON_LENGTH)) {
      throw invalid('rollback.reason must be a short string')
    }
    rollback = { from: raw.from, to: raw.to, ...(raw.reason === undefined ? {} : { reason: raw.reason }) }
  }

  const platformsValue = value.platforms === undefined ? {} : value.platforms
  if (!isRecord(platformsValue)) throw invalid('platforms must be an object')
  const platforms: Record<string, UpdateArtifact> = {}
  for (const [key, artifact] of Object.entries(platformsValue)) {
    if (!key.trim() || key.length > 64) throw invalid('platform key is invalid')
    platforms[key] = parseArtifact(artifact, key)
  }

  return {
    version,
    desc,
    history,
    channel,
    ...(minVersion === undefined ? {} : { minVersion }),
    rollback,
    platforms,
  }
}

interface ParsedVersion {
  core: number[]
  prerelease: string[]
}

const parseVersion = (input: string): ParsedVersion | null => {
  const value = input.trim().replace(/^v/i, '')
  if (!value) return null
  const [corePart, prereleasePart] = value.split('-', 2)
  if (!corePart) return null
  const core = corePart.split('.').map(part => {
    if (!/^\d+$/.test(part)) return Number.NaN
    return Number.parseInt(part, 10)
  })
  if (core.some(part => !Number.isFinite(part))) return null
  const prerelease = prereleasePart ? prereleasePart.split('.').filter(Boolean) : []
  return { core, prerelease }
}

export const isValidVersion = (version: string): boolean => parseVersion(version) !== null

const comparePrerelease = (a: string[], b: string[]): -1 | 0 | 1 => {
  if (!a.length && !b.length) return 0
  if (!a.length) return 1
  if (!b.length) return -1
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const left = a[index]
    const right = b[index]
    if (left === undefined) return -1
    if (right === undefined) return 1
    const leftNumeric = /^\d+$/.test(left)
    const rightNumeric = /^\d+$/.test(right)
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right)
      if (diff !== 0) return diff > 0 ? 1 : -1
      continue
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1
    if (left !== right) return left > right ? 1 : -1
  }
  return 0
}

/** 语义化版本比较；无法解析时抛 `INVALID_INPUT`。 */
export const compareVersions = (a: string, b: string): -1 | 0 | 1 => {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: `invalid semver: ${!left ? a : b}`,
    })
  }
  const length = Math.max(left.core.length, right.core.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (left.core[index] ?? 0) - (right.core[index] ?? 0)
    if (diff !== 0) return diff > 0 ? 1 : -1
  }
  return comparePrerelease(left.prerelease, right.prerelease)
}

/**
 * 基于自有清单决定是否更新。
 *
 * 规则：
 * - 命中 rollback.from 且目标是更低版本时优先回滚。
 * - stable 通道不接受 beta 清单。
 * - 清单版本不高于当前版本时视为已是最新。
 * - 缺少当前平台产物时不更新。
 */
export const selectUpdate = (manifest: UpdateManifest, options: SelectUpdateOptions): UpdateDecision => {
  if (!isValidVersion(options.currentVersion)) {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: `invalid current version: ${options.currentVersion}`,
    })
  }
  if (!isValidVersion(manifest.version)) {
    throw new AppError({
      code: 'INVALID_INPUT',
      message: `invalid manifest version: ${manifest.version}`,
    })
  }

  if (manifest.rollback) {
    const { from, to, reason } = manifest.rollback
    if (from === options.currentVersion && isValidVersion(to) && compareVersions(to, from) < 0) {
      return {
        action: 'rollback',
        version: to,
        reason: reason ?? 'rollback',
        ...(manifest.platforms[options.platformKey] == null ? {} : { artifact: manifest.platforms[options.platformKey] }),
      }
    }
  }

  if (options.channel === 'stable' && manifest.channel === 'beta') {
    return { action: 'none', reason: 'channel' }
  }
  if (compareVersions(manifest.version, options.currentVersion) <= 0) {
    return { action: 'none', reason: 'latest' }
  }

  const artifact = manifest.platforms[options.platformKey]
  if (!artifact) return { action: 'none', reason: 'no-artifact' }
  return { action: 'update', version: manifest.version, desc: manifest.desc, artifact }
}
