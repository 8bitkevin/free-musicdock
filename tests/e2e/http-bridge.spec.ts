import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from './helpers'

interface HttpBridgeResult {
  ok: boolean
  response?: {
    statusCode: number
    body: string
  }
}

test.describe('preload HTTP bridge', () => {
  test('渲染层通过 Main 发起请求并拿到响应', async({ launched }) => {
    const server = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ ok: true }))
    })
    await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve) })
    const { port } = server.address() as AddressInfo

    try {
      const result = await launched.page.evaluate(async(url) => {
        const api = (window as unknown as {
          fmd: { http: { request: (options: { url: string }) => { promise: Promise<HttpBridgeResult> } } }
        }).fmd
        return await api.http.request({ url }).promise
      }, `http://127.0.0.1:${port}/ping`)

      expect(result).toMatchObject({
        ok: true,
        response: {
          statusCode: 200,
          body: '{"ok":true}',
        },
      })
    } finally {
      await new Promise<void>(resolve => { server.close(() => resolve()) })
    }
  })
})
