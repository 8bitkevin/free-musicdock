// WebDAV 同步的产品配置契约与纯函数校验。
// 保持纯净，供 Main、Renderer 与单测共用。

import { z } from 'zod'

export const WEBDAV_DEFAULT_ROOT = 'free-musicdock/sync'

export interface WebDavConnectionParams {
  url: string
  username: string
  password: string
  root: string
}

export const webDavConnectionSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  username: z.string().max(256),
  password: z.string().max(512),
  root: z.string().max(256),
})

export interface WebDavConnectionResult {
  ok: boolean
  peers: string[]
  /** `ok` | `empty` | `invalid-url` | `invalid-root`；失败时为脱敏后的错误信息。 */
  message: string
}

export interface WebDavSyncStatus {
  enabled: boolean
  configured: boolean
  lastSyncAt: number
  lastError: string | null
  pending: number
  peers: string[]
  conflicts: number
}

export const isWebDavUrlValid = (url: string): boolean => {
  const value = url.trim()
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return false
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'https:') return true
    if (parsed.protocol !== 'http:') return false
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]'
  } catch {
    return false
  }
}

/** 规范化 WebDAV 根路径；包含 `..` 或空值时返回 null。 */
export const normalizeWebDavRoot = (root: string): string | null => {
  const value = root.trim().replace(/^\/+|\/+$/g, '')
  if (!value) return WEBDAV_DEFAULT_ROOT
  if (value.split('/').some(segment => segment === '.' || segment === '..')) return null
  return value
}

export const buildWebDavAuthHeader = (username: string, password: string): string | undefined => {
  if (!username && !password) return undefined
  const token = Buffer.from(`${username}:${password}`, 'utf8').toString('base64')
  return `Basic ${token}`
}

// 设备相关或敏感设置不参与同步，避免把本机路径、输出设备与凭据带到其他设备。
const UNSYNCABLE_SETTING_KEYS = new Set<string>([
  'version',
  'common.isAgreePact',
  'common.windowSizeId',
  'common.startInFullscreen',
  'common.transparentWindow',
  'player.mediaDeviceId',
  'player.volume',
  'player.isMute',
  'download.savePath',
  'desktopLyric.x',
  'desktopLyric.y',
])

const SYNCABLE_SETTING_PREFIXES = [
  'common.',
  'player.',
  'playDetail.',
  'desktopLyric.',
  'list.',
  'download.',
  'search.',
  'theme.',
] as const

/** 设置键是否参与 WebDAV 同步。 */
export const isSyncableSettingKey = (key: string): boolean => {
  if (UNSYNCABLE_SETTING_KEYS.has(key)) return false
  return SYNCABLE_SETTING_PREFIXES.some(prefix => key.startsWith(prefix))
}
