import http from 'node:http'
import { cleanupUserDataDir, expect, launchApp, test } from './helpers'

interface FakeWebDav {
  url: string
  files: Map<string, string>
  close(): Promise<void>
}

const createFakeWebDav = async(): Promise<FakeWebDav> => {
  const files = new Map<string, string>()
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)
    if (req.method === 'MKCOL') {
      res.statusCode = 201
      res.end()
      return
    }
    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(chunk as Buffer))
      req.on('end', () => {
        files.set(pathname, Buffer.concat(chunks).toString('utf8'))
        res.statusCode = 201
        res.end()
      })
      return
    }
    if (req.method === 'PROPFIND') {
      const dir = pathname.replace(/\/+$/, '')
      const children = [...files.keys()].filter(path => path.slice(0, path.lastIndexOf('/')) === dir)
      const responses = children
        .map(path => `<d:response><d:href>${encodeURI(path)}</d:href></d:response>`)
        .join('')
      res.statusCode = 207
      res.setHeader('content-type', 'application/xml; charset=utf-8')
      res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>`)
      return
    }
    if (req.method === 'GET') {
      const body = files.get(pathname)
      res.statusCode = body == null ? 404 : 200
      res.end(body ?? '')
      return
    }
    res.statusCode = 405
    res.end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}/dav`,
    files,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  }
}

test.describe('WebDAV sync', () => {
  test('设置页可测试连接、启用后上传设置与我的列表', async({ launched }) => {
    const dav = await createFakeWebDav()
    const { page } = launched
    try {
      await page.evaluate(url => {
        const fmdData = (window as unknown as { fmdData: { updateSetting: (setting: Record<string, unknown>) => void } }).fmdData
        fmdData.updateSetting({
          'sync.webdav.enable': false,
          'sync.webdav.url': url,
          'sync.webdav.username': '',
          'sync.webdav.password': '',
          'sync.webdav.root': 'fmd-e2e',
        })
      }, dav.url)
      await page.waitForTimeout(500)

      await page.evaluate(() => {
        window.location.hash = '#/setting?name=SettingSync'
      })
      const panel = page.locator('#setting-panel-SettingSync')
      await expect(panel).toContainText('WebDAV sync')

      await panel.getByRole('button', { name: 'Test connection' }).click()
      await expect(panel).toContainText('Connected. No other devices found yet')

      await page.evaluate(() => {
        const fmdData = (window as unknown as { fmdData: { updateSetting: (setting: Record<string, unknown>) => void } }).fmdData
        fmdData.updateSetting({ 'sync.webdav.enable': true })
      })

      await expect.poll(() => [...dav.files.keys()].some(path => path.includes('/devices/')), { timeout: 20_000 }).toBe(true)

      const deviceFile = [...dav.files.entries()].find(([path]) => path.includes('/devices/'))
      expect(deviceFile).toBeTruthy()
      const payload = JSON.parse(deviceFile?.[1] ?? '{}') as {
        ops: Array<{ entity: string, entityId: string }>
      }
      expect(payload.ops.some(op => op.entity === 'setting')).toBe(true)
      expect(payload.ops.some(op => op.entity === 'list' && op.entityId === 'love')).toBe(true)

      await panel.getByRole('button', { name: 'Sync now' }).click()
      await expect(panel).toContainText('Last sync')
    } finally {
      await dav.close()
    }
  })

  test('两台设备经 WebDAV 收敛设置与我的列表', async() => {
    const dav = await createFakeWebDav()
    const first = await launchApp()
    const second = await launchApp()
    const configure = async(page: typeof first.page, url: string) => {
      await page.evaluate(({ url }) => {
        const fmdData = (window as unknown as { fmdData: { updateSetting: (setting: Record<string, unknown>) => void } }).fmdData
        fmdData.updateSetting({
          'sync.webdav.enable': false,
          'sync.webdav.url': url,
          'sync.webdav.username': '',
          'sync.webdav.password': '',
          'sync.webdav.root': 'fmd-e2e',
        })
      }, { url })
      await page.waitForTimeout(500)
      await page.evaluate(() => {
        const fmdData = (window as unknown as { fmdData: { updateSetting: (setting: Record<string, unknown>) => void } }).fmdData
        fmdData.updateSetting({ 'sync.webdav.enable': true })
      })
      await expect.poll(async() => {
        return await page.evaluate(async() => {
          const status = await (window as unknown as {
            fmd: { ipc: { invoke: (name: string) => Promise<{ configured: boolean }> } }
          }).fmd.ipc.invoke('winMain_sync_webdav_status')
          return status.configured
        })
      }, { timeout: 15_000 }).toBe(true)
    }
    const syncNow = async(page: typeof first.page) => {
      await page.evaluate(async() => {
        await (window as unknown as { fmd: { ipc: { invoke: (name: string) => Promise<unknown> } } })
          .fmd.ipc.invoke('winMain_sync_webdav_sync')
      })
    }
    try {
      await configure(first.page, dav.url)
      await first.page.evaluate(() => {
        const fmdData = (window as unknown as {
          fmdData: { updateSetting: (setting: Record<string, unknown>) => void }
        }).fmdData
        fmdData.updateSetting({ 'common.fontSize': 18 })
      })
      await first.page.waitForTimeout(1_000)
      await syncNow(first.page)
      await expect.poll(() => new Set([...dav.files.keys()].filter(path => path.includes('/devices/'))).size, { timeout: 20_000 }).toBe(1)

      // 对端尚未拉取时再次上传其他实体，较早的 fontSize 仍必须保留。
      await first.page.evaluate(() => {
        const fmdData = (window as unknown as {
          fmdData: { updateSetting: (setting: Record<string, unknown>) => void }
        }).fmdData
        fmdData.updateSetting({ 'common.langId': 'zh-cn' })
      })
      await first.page.waitForTimeout(1_000)
      await syncNow(first.page)

      // 新设备首次启用时先拉取远端完整状态，避免用本地默认值覆盖已有设置。
      await configure(second.page, dav.url)
      await expect.poll(async() => {
        return await second.page.evaluate(() => {
          return (window as unknown as { fmdData: { appSetting: Record<string, unknown> } }).fmdData.appSetting['common.fontSize']
        })
      }, { timeout: 15_000 }).toBe(18)
      await expect.poll(async() => {
        return await second.page.evaluate(() => {
          return (window as unknown as { fmdData: { appSetting: Record<string, unknown> } }).fmdData.appSetting['common.langId']
        })
      }, { timeout: 15_000 }).toBe('zh-cn')

      await first.page.evaluate(() => {
        const fmdData = (window as unknown as {
          fmdData: { updateSetting: (setting: Record<string, unknown>) => void }
        }).fmdData
        fmdData.updateSetting({ 'common.fontSize': 19 })
      })
      await first.page.waitForTimeout(1_000)
      await syncNow(first.page)
      await syncNow(second.page)
      await expect.poll(async() => {
        return await second.page.evaluate(() => {
          return (window as unknown as { fmdData: { appSetting: Record<string, unknown> } }).fmdData.appSetting['common.fontSize']
        })
      }, { timeout: 15_000 }).toBe(19)

      await second.page.evaluate(() => {
        const fmdData = (window as unknown as {
          fmdData: { updateSetting: (setting: Record<string, unknown>) => void }
        }).fmdData
        fmdData.updateSetting({ 'common.fontSize': 20 })
      })
      await second.page.waitForTimeout(1_000)
      await syncNow(second.page)
      await syncNow(first.page)
      await expect.poll(async() => {
        return await first.page.evaluate(() => {
          return (window as unknown as { fmdData: { appSetting: Record<string, unknown> } }).fmdData.appSetting['common.fontSize']
        })
      }, { timeout: 15_000 }).toBe(20)

      await first.page.evaluate(async() => {
        await (window as unknown as { fmd: { ipc: { invoke: (name: string, params?: unknown) => Promise<unknown> } } })
          .fmd.ipc.invoke('player_list_add', {
            position: 0,
            listInfos: [{ id: 'e2e-webdav-list', name: 'WebDAV E2E', locationUpdateTime: null }],
          })
      })
      await first.page.waitForTimeout(2_500)
      await syncNow(first.page)
      await syncNow(second.page)
      await expect.poll(async() => {
        return await second.page.evaluate(() => {
          const lists = (window as unknown as { fmdData: { userLists: Array<{ id: string }> } }).fmdData.userLists
          return lists.some(list => list.id === 'e2e-webdav-list')
        })
      }, { timeout: 15_000 }).toBe(true)
    } finally {
      await first.close()
      await second.close()
      cleanupUserDataDir(first.userDataDir)
      cleanupUserDataDir(second.userDataDir)
      await dav.close()
    }
  })
})
