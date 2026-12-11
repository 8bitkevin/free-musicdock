import { describe, expect, it } from 'vitest'
import {
  FixedWindowRateLimiter,
  extractBearerToken,
  getRequiredScope,
  isAllowedCorsOrigin,
  normalizeOpenApiPath,
  resolveTokenScopes,
} from '@main/modules/openApi/auth'

const tokens = {
  control: 'control-token',
  read: 'read-token',
}

describe('extractBearerToken', () => {
  it('解析 Bearer token', () => {
    expect(extractBearerToken('Bearer abc')).toBe('abc')
    expect(extractBearerToken('bearer abc')).toBe('abc')
  })

  it('拒绝缺失或非法格式', () => {
    expect(extractBearerToken(undefined)).toBe(null)
    expect(extractBearerToken('Basic abc')).toBe(null)
    expect(extractBearerToken('Bearer ')).toBe(null)
  })
})

describe('resolveTokenScopes', () => {
  it('控制 token 拥有 read + control', () => {
    expect([...resolveTokenScopes('control-token', tokens) ?? []]).toEqual(['read', 'control'])
  })

  it('只读 token 仅拥有 read', () => {
    expect([...resolveTokenScopes('read-token', tokens) ?? []]).toEqual(['read'])
  })

  it('拒绝空 token 与未知 token', () => {
    expect(resolveTokenScopes(null, tokens)).toBe(null)
    expect(resolveTokenScopes('other', tokens)).toBe(null)
    expect(resolveTokenScopes('control-token', { control: '', read: '' })).toBe(null)
  })
})

describe('getRequiredScope', () => {
  it('读接口要求 read，控制接口要求 control', () => {
    expect(getRequiredScope('/status')).toBe('read')
    expect(getRequiredScope('/lyric')).toBe('read')
    expect(getRequiredScope('/subscribe-player-status')).toBe('read')
    expect(getRequiredScope('/pause')).toBe('control')
    expect(getRequiredScope('/seek')).toBe('control')
    expect(getRequiredScope('/unknown')).toBe(null)
  })

  it('兼容 /v1 前缀与末尾斜杠', () => {
    expect(normalizeOpenApiPath('/v1/status')).toBe('/status')
    expect(normalizeOpenApiPath('/v1/status/')).toBe('/status')
    expect(normalizeOpenApiPath('/v1')).toBe('/')
    expect(normalizeOpenApiPath('/status/')).toBe('/status')
    expect(getRequiredScope('/v1/status')).toBe('read')
    expect(getRequiredScope('/v1/pause')).toBe('control')
    expect(getRequiredScope('/v1/unknown')).toBe(null)
  })
})

describe('isAllowedCorsOrigin', () => {
  it('只允许本机来源', () => {
    expect(isAllowedCorsOrigin('http://localhost:3000')).toBe(true)
    expect(isAllowedCorsOrigin('http://127.0.0.1:5173')).toBe(true)
    expect(isAllowedCorsOrigin('https://localhost')).toBe(true)
    expect(isAllowedCorsOrigin('https://evil.example')).toBe(false)
    expect(isAllowedCorsOrigin('http://192.168.1.10:3000')).toBe(false)
    expect(isAllowedCorsOrigin('null')).toBe(false)
  })
})

describe('FixedWindowRateLimiter', () => {
  it('窗口内超过上限后拒绝，窗口结束后恢复', () => {
    const limiter = new FixedWindowRateLimiter(2, 1000)
    expect(limiter.check('ip', 0).allowed).toBe(true)
    expect(limiter.check('ip', 100).allowed).toBe(true)
    const denied = limiter.check('ip', 200)
    expect(denied.allowed).toBe(false)
    expect(denied.retryAfterSeconds).toBe(1)
    expect(limiter.check('ip', 1100).allowed).toBe(true)
  })

  it('不同来源分别计数', () => {
    const limiter = new FixedWindowRateLimiter(1, 1000)
    expect(limiter.check('a', 0).allowed).toBe(true)
    expect(limiter.check('a', 1).allowed).toBe(false)
    expect(limiter.check('b', 2).allowed).toBe(true)
  })
})
