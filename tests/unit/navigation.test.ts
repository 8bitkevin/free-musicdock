import { describe, expect, it } from 'vitest'
import { isAllowedAppNavigation, isExternalNavigation } from '@shared/navigation'

describe('isAllowedAppNavigation', () => {
  it('允许开发服务器页面', () => {
    expect(isAllowedAppNavigation('http://localhost:5173/renderer/index.html', {
      devUrl: 'http://localhost:5173',
    })).toBe(true)
  })

  it('允许打包后的应用页面', () => {
    expect(isAllowedAppNavigation('file:///app/dist/renderer/index.html?os=mac')).toBe(true)
    expect(isAllowedAppNavigation('file:///app/dist/renderer-lyric/index.html')).toBe(true)
  })

  it('拒绝外部与本地非应用页面', () => {
    expect(isAllowedAppNavigation('https://example.com')).toBe(false)
    expect(isAllowedAppNavigation('file:///etc/passwd')).toBe(false)
    expect(isAllowedAppNavigation('about:blank')).toBe(false)
    expect(isAllowedAppNavigation('')).toBe(false)
  })

  it('支持额外白名单', () => {
    expect(isAllowedAppNavigation('devtools://devtools/bundled/inspector.html', {
      whitelist: [/^devtools:/],
    })).toBe(true)
  })

  it('区分外部链接', () => {
    expect(isExternalNavigation('https://example.com')).toBe(true)
    expect(isExternalNavigation('http://example.com')).toBe(true)
    expect(isExternalNavigation('file:///app/dist/renderer/index.html')).toBe(false)
  })
})
