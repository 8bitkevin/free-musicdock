import { describe, expect, it } from 'vitest'
import { normalizeHttpRequest } from '@shared/http'

describe('normalizeHttpRequest', () => {
  it('接受 http(s) 并归一化方法与超时', () => {
    const request = normalizeHttpRequest({
      requestId: 'req-1',
      url: 'https://example.com/api',
      method: 'POST',
      timeout: 999_999,
    })
    expect(request.method).toBe('post')
    expect(request.timeout).toBe(60_000)
    expect(request.format).toBe('json')
  })

  it('默认超时 15s，并限制最小值', () => {
    expect(normalizeHttpRequest({ requestId: 'r', url: 'http://a.b' }).timeout).toBe(15_000)
    expect(normalizeHttpRequest({ requestId: 'r', url: 'http://a.b', timeout: 0 }).timeout).toBe(1)
    expect(normalizeHttpRequest({ requestId: 'r', url: 'http://a.b', timeout: Number.NaN }).timeout).toBe(15_000)
  })

  it('支持 text / script 格式', () => {
    expect(normalizeHttpRequest({ requestId: 'r', url: 'http://a.b', format: 'script' }).format).toBe('script')
    expect(normalizeHttpRequest({ requestId: 'r', url: 'http://a.b', format: 'text' }).format).toBe('text')
  })

  it('拒绝非 http(s) 协议与非法 URL', () => {
    expect(() => normalizeHttpRequest({ requestId: 'r', url: 'file:///etc/passwd' })).toThrow('Unsupported HTTP protocol')
    expect(() => normalizeHttpRequest({ requestId: 'r', url: 'not-a-url' })).toThrow('Invalid HTTP url')
    expect(() => normalizeHttpRequest({ requestId: 'r', url: '' })).toThrow('Invalid HTTP url')
  })

  it('拒绝未知方法与非法 payload', () => {
    expect(() => normalizeHttpRequest({ requestId: 'r', url: 'http://a.b', method: 'trace' })).toThrow('Unsupported HTTP method')
    expect(() => normalizeHttpRequest(null)).toThrow('Invalid HTTP payload')
    expect(() => normalizeHttpRequest({ url: 'http://a.b' })).toThrow('Invalid HTTP requestId')
  })

  it('过滤非法的 header 值', () => {
    const request = normalizeHttpRequest({
      requestId: 'r',
      url: 'http://a.b',
      headers: {
        accept: 'application/json',
        count: 2,
        list: ['a', 'b'],
        empty: undefined,
        nested: { a: 1 },
        mixed: ['a', 1],
      },
    })
    expect(request.headers).toEqual({
      accept: 'application/json',
      count: '2',
      list: ['a', 'b'],
    })
  })
})
