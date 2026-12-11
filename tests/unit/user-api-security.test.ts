import { describe, expect, it } from 'vitest'
import {
  UserApiRequestLimiter,
  isHostAllowed,
  matchNetworkPattern,
} from '@shared/userApiPermissions'
import { parseUserApiManifest } from '@shared/userApiManifest'

describe('matchNetworkPattern', () => {
  it('匹配精确域名与通配子域名', () => {
    expect(matchNetworkPattern('api.example.com', 'api.example.com')).toBe(true)
    expect(matchNetworkPattern('api.example.com', '*.example.com')).toBe(true)
    expect(matchNetworkPattern('example.com', '*.example.com')).toBe(true)
    expect(matchNetworkPattern('www.example.com', 'example.com')).toBe(false)
  })

  it('忽略大小写、结尾点与协议前缀', () => {
    expect(matchNetworkPattern('API.Example.COM.', 'https://api.example.com/path')).toBe(true)
    expect(matchNetworkPattern('api.example.com', 'API.EXAMPLE.COM')).toBe(true)
  })

  it('拒绝空值与通配符之外的非法输入', () => {
    expect(matchNetworkPattern('', '*')).toBe(false)
    expect(matchNetworkPattern('example.com', '')).toBe(false)
  })
})

describe('isHostAllowed', () => {
  it('未声明白名单时按兼容策略放行', () => {
    expect(isHostAllowed('anything.example', undefined)).toBe(true)
  })

  it('声明空数组时禁止联网', () => {
    expect(isHostAllowed('anything.example', [])).toBe(false)
  })

  it('按白名单判断，* 表示全部放行', () => {
    expect(isHostAllowed('api.example.com', ['*.example.com'])).toBe(true)
    expect(isHostAllowed('evil.example', ['*.example.com'])).toBe(false)
    expect(isHostAllowed('evil.example', ['*'])).toBe(true)
  })
})

describe('UserApiRequestLimiter', () => {
  it('窗口内超过次数上限后拒绝', () => {
    const limiter = new UserApiRequestLimiter(2, 1000, 8)
    expect(limiter.acquire(0).allowed).toBe(true)
    expect(limiter.acquire(100).allowed).toBe(true)
    const denied = limiter.acquire(200)
    expect(denied.allowed).toBe(false)
    expect(denied.reason).toBe('RATE_LIMITED')
    expect(limiter.acquire(1200).allowed).toBe(true)
  })

  it('并发超限时拒绝，释放后恢复', () => {
    const limiter = new UserApiRequestLimiter(10, 1000, 1)
    const first = limiter.acquire(0)
    expect(first.allowed).toBe(true)
    const second = limiter.acquire(1)
    expect(second.allowed).toBe(false)
    expect(second.reason).toBe('CONCURRENCY_LIMITED')
    first.release()
    expect(limiter.acquire(2).allowed).toBe(true)
  })

  it('reset 后重新计数', () => {
    const limiter = new UserApiRequestLimiter(1, 1000, 1)
    expect(limiter.acquire(0).allowed).toBe(true)
    expect(limiter.acquire(1).allowed).toBe(false)
    limiter.reset()
    expect(limiter.acquire(2).allowed).toBe(true)
  })
})

describe('parseUserApiManifest', () => {
  it('解析头部字段与 @network', () => {
    const manifest = parseUserApiManifest(`/*
 * @name Demo
 * @description Demo source
 * @author tester
 * @version 1.0.0
 * @network api.example.com, *.cdn.example.com
 */
const a = 1`)
    expect(manifest.name).toBe('Demo')
    expect(manifest.description).toBe('Demo source')
    expect(manifest.network).toEqual(['api.example.com', '*.cdn.example.com'])
  })

  it('未声明 @network 时返回 undefined', () => {
    const manifest = parseUserApiManifest(`/*
 * @name Legacy
 */`)
    expect(manifest.network).toBeUndefined()
  })

  it('缺失头部注释时报错', () => {
    expect(() => parseUserApiManifest('const a = 1')).toThrow('无效的自定义源文件')
  })
})
