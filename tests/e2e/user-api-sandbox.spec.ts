import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page } from 'playwright'
import { expect, test } from './helpers'

interface IpcBridge {
  ipc: {
    invoke: (channel: string, params?: unknown) => Promise<unknown>
  }
}

interface UserApiStatus {
  status: boolean
  message?: string
}

const invoke = async<T>(page: Page, channel: string, params?: unknown): Promise<T> => {
  return await page.evaluate(async({ channel, params }) => {
    const ipc = (window as unknown as { fmd: IpcBridge }).fmd.ipc
    return await ipc.invoke(channel, params) as unknown
  }, { channel, params }) as T
}

const sleep = async(ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const buildUserApiScript = (port: number): string => `/*
 * @name E2E API
 * @description typed ipc e2e
 * @version 1.0.0
 * @network 127.0.0.1
 */
if (!lx || !fmd) throw new Error('user api globals missing')
lx.send(lx.EVENT_NAMES.inited, {
  sources: {
    kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
  },
})
lx.request('http://example.com/blocked', {}, (err) => {
  const blocked = err ? err.message : 'no-error'
  fmd.request('http://127.0.0.1:${port}/ok', {}, (err2, resp, body) => {
    window.__fmdUserApiResult = {
      blocked,
      allowedError: err2 ? err2.message : null,
      status: resp ? resp.statusCode : null,
      body,
    }
  })
})
`

test.describe('user api sandbox', () => {
  test('manifest 白名单拒绝未授权域名并放行声明域名', async({ launched }) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
    const port = (server.address() as AddressInfo).port

    const imported = await invoke<{ apiInfo: { id: string } }>(
      launched.page,
      'winMain_import_user_api',
      buildUserApiScript(port),
    )

    try {
      expect(imported.apiInfo.id).toBeTruthy()
      await invoke(launched.page, 'winMain_set_user_api', imported.apiInfo.id)

      let status: UserApiStatus | null = null
      for (let i = 0; i < 50; i++) {
        status = await invoke<UserApiStatus>(launched.page, 'winMain_get_user_api_status')
        if (status.status) break
        await sleep(200)
      }
      expect(status?.status).toBe(true)

      let userApiPage: Page | undefined
      for (let i = 0; i < 50; i++) {
        userApiPage = launched.app.windows().find(page => page.url().startsWith('data:text/html'))
        if (userApiPage) break
        await sleep(100)
      }
      expect(userApiPage).toBeTruthy()

      await userApiPage?.waitForFunction(() => {
        return Boolean((window as unknown as { __fmdUserApiResult?: unknown }).__fmdUserApiResult)
      }, undefined, { timeout: 15_000 })

      const result = await userApiPage?.evaluate(() => {
        return (window as unknown as {
          __fmdUserApiResult?: {
            blocked: string
            allowedError: string | null
            status: number | null
            body: unknown
          }
        }).__fmdUserApiResult
      })

      expect(result?.blocked).toContain('Domain not allowed')
      expect(result?.allowedError).toBe(null)
      expect(result?.status).toBe(200)
      expect(result?.body).toEqual({ ok: true })
    } finally {
      server.close()
      await invoke(launched.page, 'winMain_remove_user_api', [imported.apiInfo.id]).catch(() => {})
    }
  })
})
