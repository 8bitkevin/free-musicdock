// 开放 API 的鉴权与限流纯逻辑：不依赖 Electron，便于单测。

import { randomBytes, timingSafeEqual } from 'node:crypto'

export type OpenApiScope = 'read' | 'control'

export interface OpenApiTokens {
  control: string
  read: string
}

export const generateToken = (): string => randomBytes(32).toString('hex')

const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/**
 * 解析 token 的 scope：控制 token 拥有 read + control，只读 token 仅拥有 read。
 */
export const resolveTokenScopes = (token: string | null, tokens: OpenApiTokens): Set<OpenApiScope> | null => {
  if (!token) return null
  if (tokens.control && safeEqual(token, tokens.control)) return new Set<OpenApiScope>(['read', 'control'])
  if (tokens.read && safeEqual(token, tokens.read)) return new Set<OpenApiScope>(['read'])
  return null
}

const readPaths = new Set(['/status', '/lyric', '/lyric-all', '/subscribe-player-status'])
const controlPaths = new Set([
  '/play',
  '/pause',
  '/skip-next',
  '/skip-prev',
  '/seek',
  '/collect',
  '/uncollect',
  '/volume',
  '/mute',
])

/**
 * 统一去掉可选的 `/v1` 前缀与末尾斜杠，兼容旧的无前缀路径。
 */
export const normalizeOpenApiPath = (pathname: string): string => {
  const trimmed = pathname.replace(/\/+$/, '') || '/'
  if (trimmed === '/v1') return '/'
  if (trimmed.startsWith('/v1/')) return trimmed.slice(3)
  return trimmed
}

export const getRequiredScope = (pathname: string): OpenApiScope | null => {
  const normalized = normalizeOpenApiPath(pathname)
  if (readPaths.has(normalized)) return 'read'
  if (controlPaths.has(normalized)) return 'control'
  return null
}

export const isAllowedCorsOrigin = (origin: string): boolean => {
  return /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)
}

export const extractBearerToken = (authorization: string | undefined): string | null => {
  if (!authorization) return null
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
  return match?.[1]?.trim() || null
}

export interface RateLimitDecision {
  allowed: boolean
  retryAfterSeconds: number
}

/**
 * 固定窗口限流：默认每分钟 120 次。
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, { count: number, resetAt: number }>()

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  check(key: string, now = Date.now()): RateLimitDecision {
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs })
      return { allowed: true, retryAfterSeconds: 0 }
    }
    if (bucket.count >= this.limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      }
    }
    bucket.count += 1
    return { allowed: true, retryAfterSeconds: 0 }
  }

  reset(): void {
    this.buckets.clear()
  }
}
