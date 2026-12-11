import { describe, expect, it } from 'vitest'
import { WebDavStore, type WebDavHttp, type WebDavRequest } from '@root/infrastructure/sync/webdav'

const createFakeHttp = () => {
  const calls: WebDavRequest[] = []
  const dirs = new Set<string>()
  const files = new Map<string, string>()
  const http: WebDavHttp = {
    async request(request) {
      calls.push(request)
      const parent = request.url.slice(0, request.url.lastIndexOf('/'))
      if (request.method === 'MKCOL') {
        dirs.add(request.url)
        return { status: 201, body: '' }
      }
      if (request.method === 'PUT') {
        if (!dirs.has(parent)) return { status: 409, body: '' }
        files.set(request.url, request.body ?? '')
        return { status: 201, body: '' }
      }
      const body = files.get(request.url)
      return body == null ? { status: 404, body: '' } : { status: 200, body }
    },
  }
  return { http, calls, dirs, files }
}

describe('WebDavStore', () => {
  it('父目录缺失时先 MKCOL 再重试 PUT，并可回读', async() => {
    const fake = createFakeHttp()
    const store = new WebDavStore('https://dav.example.com/musicdock', fake.http, 'Basic abc')

    await store.put('state/oplog.json', '{"ok":true}')
    expect(fake.calls.map(call => call.method)).toEqual(['PUT', 'MKCOL', 'PUT'])
    expect(fake.calls[0]?.headers?.Authorization).toBe('Basic abc')
    expect(fake.calls[0]?.url).toBe('https://dav.example.com/musicdock/state/oplog.json')

    expect(await store.get('state/oplog.json')).toBe('{"ok":true}')
    expect(await store.get('missing.json')).toBe(null)
  })

  it('拒绝路径穿越', async() => {
    const fake = createFakeHttp()
    const store = new WebDavStore('https://dav.example.com/musicdock', fake.http)
    await expect(store.get('../secret')).rejects.toThrow('Invalid WebDAV path')
    await expect(store.put('a/../../b', 'x')).rejects.toThrow('Invalid WebDAV path')
  })

  it('非 2xx/404 响应抛出错误', async() => {
    const http: WebDavHttp = {
      async request() {
        return { status: 500, body: '' }
      },
    }
    const store = new WebDavStore('https://dav.example.com/musicdock', http)
    await expect(store.get('a.json')).rejects.toThrow('WebDAV GET a.json failed: 500')
    await expect(store.put('a.json', '{}')).rejects.toThrow('WebDAV PUT a.json failed: 500')
    await expect(store.list('devices')).rejects.toThrow('WebDAV PROPFIND devices failed: 500')
  })

  it('PROPFIND 只返回目录下的直接子项并解码名称', async() => {
    const calls: WebDavRequest[] = []
    const http: WebDavHttp = {
      async request(request) {
        calls.push(request)
        return {
          status: 207,
          body: `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:">
  <d:response><d:href>/musicdock/devices/</d:href></d:response>
  <d:response><d:href>/musicdock/devices/a.json</d:href></d:response>
  <d:response><d:href>https://dav.example.com/musicdock/devices/b%20c.json</d:href></d:response>
  <d:response><d:href>/musicdock/devices/nested/</d:href></d:response>
  <d:response><d:href>/musicdock/other.json</d:href></d:response>
</d:multistatus>`,
        }
      },
    }
    const store = new WebDavStore('https://dav.example.com/musicdock', http, 'Basic abc')

    expect(await store.list('devices')).toEqual(['a.json', 'b c.json'])
    expect(calls[0]?.method).toBe('PROPFIND')
    expect(calls[0]?.headers?.Depth).toBe('1')
    expect(calls[0]?.headers?.Authorization).toBe('Basic abc')
  })

  it('PROPFIND 目录不存在时返回空列表', async() => {
    const http: WebDavHttp = {
      async request() {
        return { status: 404, body: '' }
      },
    }
    const store = new WebDavStore('https://dav.example.com/musicdock', http)
    expect(await store.list('devices')).toEqual([])
  })
})
