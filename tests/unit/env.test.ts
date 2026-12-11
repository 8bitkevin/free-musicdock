import { describe, expect, it } from 'vitest'
import { parseAppEnv } from '@shared/env'

describe('parseAppEnv', () => {
  it('未设置 NODE_ENV 时按生产环境处理', () => {
    const env = parseAppEnv()
    expect(env.name).toBe('production')
    expect(env.isProd).toBe(true)
    expect(env.isDev).toBe(false)
    expect(env.isTest).toBe(false)
    expect(env.rendererUrl).toBeNull()
    expect(env.disableSecurityWarnings).toBe(false)
  })

  it('识别 development 与 test', () => {
    expect(parseAppEnv({ NODE_ENV: 'development' }).isDev).toBe(true)
    expect(parseAppEnv({ NODE_ENV: 'test' }).isTest).toBe(true)
  })

  it('拒绝非法的 NODE_ENV', () => {
    expect(() => parseAppEnv({ NODE_ENV: 'staging' })).toThrow('Invalid NODE_ENV')
  })

  it('校验并归一化 ELECTRON_RENDERER_URL', () => {
    expect(parseAppEnv({ ELECTRON_RENDERER_URL: 'http://localhost:5173/' }).rendererUrl)
      .toBe('http://localhost:5173')
    expect(() => parseAppEnv({ ELECTRON_RENDERER_URL: 'not-a-url' }))
      .toThrow('Invalid ELECTRON_RENDERER_URL')
    expect(() => parseAppEnv({ ELECTRON_RENDERER_URL: 'ftp://localhost:5173' }))
      .toThrow('ELECTRON_RENDERER_URL must use http(s)')
  })

  it('解析 ELECTRON_DISABLE_SECURITY_WARNINGS 布尔值', () => {
    expect(parseAppEnv({ ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }).disableSecurityWarnings).toBe(true)
    expect(parseAppEnv({ ELECTRON_DISABLE_SECURITY_WARNINGS: '1' }).disableSecurityWarnings).toBe(true)
    expect(parseAppEnv({ ELECTRON_DISABLE_SECURITY_WARNINGS: '0' }).disableSecurityWarnings).toBe(false)
    expect(parseAppEnv({ ELECTRON_DISABLE_SECURITY_WARNINGS: '' }).disableSecurityWarnings).toBe(false)
    expect(() => parseAppEnv({ ELECTRON_DISABLE_SECURITY_WARNINGS: 'yes' }))
      .toThrow('Invalid ELECTRON_DISABLE_SECURITY_WARNINGS')
  })
})
