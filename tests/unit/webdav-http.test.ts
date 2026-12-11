import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebDavStore } from '@root/infrastructure/sync/webdav'
import { createWebDavHttp } from '@main/modules/sync/v2/webdavHttp'

let server: http.Server
let port = 0
const dirs = new Set<string>()
const files = new Map<string, string>()
const calls: Array<{ method: string | undefined, url: string | undefined, auth: string | undefined }> = []

beforeAll(async() => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(Buffer.from(chunk)))
    req.on('end', () => {
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization })
      const parent = (req.url ?? '').slice(0, (req.url ?? '').lastIndexOf('/'))
      if (req.method === 'MKCOL') {
        dirs.add(req.url ?? '')
        res.statusCode = 201
        res.end()
        return
      }
      if (req.method === 'PUT') {
        if (!dirs.has(parent)) {
          res.statusCode = 409
          res.end()
          return
        }
        files.set(req.url ?? '', Buffer.concat(chunks).toString('utf8'))
        res.statusCode = 201
        res.end()
        return
      }
      if (req.method === 'GET') {
        const body = files.get(req.url ?? '')
        if (body == null) {
          res.statusCode = 404
          res.end()
          return
        }
        res.statusCode = 200
        res.end(body)
        return
      }
      res.statusCode = 405
      res.end()
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address == null || typeof address === 'string') throw new Error('server address unavailable')
  port = address.port
})

afterAll(async() => {
  await new Promise<void>(resolve => server.close(() => resolve()))
})

describe('Main WebDAV HTTP adapter', () => {
  it('通过真实 HTTP 完成 MKCOL + PUT + GET', async() => {
    const store = new WebDavStore(`http://127.0.0.1:${port}/dav`, createWebDavHttp(), 'Basic abc')

    await store.put('state/oplog.json', '{"ok":true}')
    expect(await store.get('state/oplog.json')).toBe('{"ok":true}')
    expect(await store.get('state/missing.json')).toBe(null)
    expect(calls.some(call => call.method === 'MKCOL')).toBe(true)
    expect(calls.every(call => call.auth === 'Basic abc')).toBe(true)
  })
})
