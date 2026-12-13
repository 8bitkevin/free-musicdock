import {
  cleanupUserDataDir,
  dismissEmptyDeviceTip,
  expect,
  launchApp,
  readSqliteSetting,
  waitForSqliteSetting,
  test,
} from './helpers'

const waitForSqliteStringChange = async(
  databasePath: string,
  key: string,
  previous: string | null,
  timeout = 15_000,
): Promise<string> => {
  let value = ''
  await waitForSqliteSetting(databasePath, key, (next) => {
    if (typeof next === 'string' && next && next !== previous) {
      value = next
      return true
    }
    return false
  }, timeout)
  return value
}

const waitForServerUp = async(url: string, timeout = 10_000): Promise<void> => {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(500) })
      if (res.status === 401) return
    } catch {
      // 服务尚未监听，继续轮询
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('timeout waiting for open api server')
}

const waitForServerDown = async(url: string, timeout = 10_000): Promise<void> => {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(500) })
    } catch {
      return
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('open api server is still running')
}

test.describe('open api auth', () => {
  test('设置页启用生成 token、鉴权、scope、POST 控制与端口释放', async() => {
    const port = 25000 + Math.floor(Math.random() * 3000)
    const launched = await launchApp({ setting: { 'openAPI.port': String(port) } })
    const { page, databasePath } = launched
    const secureStorageAvailable = await launched.app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable())
    // 无系统密钥环的环境（如 headless Linux CI 容器）无法加密存储 token，整条链路依赖它，跳过而非放行
    test.skip(!secureStorageAvailable, '系统安全存储不可用（CI 容器无密钥环）')
    expect(secureStorageAvailable).toBe(true)
    const base = `http://127.0.0.1:${port}`

    try {
      await dismissEmptyDeviceTip(page)
      await page.locator('#left a[href="#/setting"]').click()
      await page.getByRole('tab', { name: 'Open API' }).click()
      await expect(page.locator('#sync')).toBeVisible()

      await page.locator('label[for="setting_open_api_enable"]').click()
      await waitForSqliteSetting(databasePath, 'openAPI.enable', value => value === true)
      const storedControlToken = await waitForSqliteStringChange(databasePath, 'openAPI.token', null)
      const storedReadToken = readSqliteSetting(databasePath, 'openAPI.readToken')
      const readAppToken = async(key: 'openAPI.token' | 'openAPI.readToken'): Promise<string> => {
        return await page.evaluate(settingKey => {
          const settings = (window as unknown as { fmdData: { appSetting: Record<string, string> } }).fmdData.appSetting
          return settings[settingKey]
        }, key)
      }
      const controlToken = await readAppToken('openAPI.token')
      const readToken = await readAppToken('openAPI.readToken')
      expect(controlToken).toBeTruthy()
      expect(readToken).toBeTruthy()
      expect(storedControlToken).toMatch(/^fmd-secret:v1:/)
      expect(storedControlToken).not.toContain(controlToken)
      expect(storedReadToken).toMatch(/^fmd-secret:v1:/)
      expect(storedReadToken).not.toContain(readToken)
      await expect(page.getByText(controlToken, { exact: false })).toBeVisible()

      await waitForServerUp(`${base}/status`)

      const noToken = await fetch(`${base}/status`)
      expect(noToken.status).toBe(401)

      const withControlToken = await fetch(`${base}/status`, {
        headers: { Authorization: `Bearer ${controlToken}` },
      })
      expect(withControlToken.status).toBe(200)

      const withReadToken = await fetch(`${base}/status`, {
        headers: { Authorization: `Bearer ${String(readToken)}` },
      })
      expect(withReadToken.status).toBe(200)

      const v1Status = await fetch(`${base}/v1/status`, {
        headers: { Authorization: `Bearer ${String(readToken)}` },
      })
      expect(v1Status.status).toBe(200)

      const v1Control = await fetch(`${base}/v1/pause`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${controlToken}` },
      })
      expect(v1Control.status).toBe(200)

      const readTokenControl = await fetch(`${base}/pause`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${String(readToken)}` },
      })
      expect(readTokenControl.status).toBe(403)

      const getControl = await fetch(`${base}/pause`, {
        headers: { Authorization: `Bearer ${controlToken}` },
      })
      expect(getControl.status).toBe(405)

      const postControl = await fetch(`${base}/pause`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${controlToken}` },
      })
      expect(postControl.status).toBe(200)

      const blockedOrigin = await fetch(`${base}/status`, {
        headers: {
          Authorization: `Bearer ${controlToken}`,
          Origin: 'https://evil.example',
        },
      })
      expect(blockedOrigin.status).toBe(403)

      const allowedOrigin = await fetch(`${base}/status`, {
        headers: {
          Authorization: `Bearer ${controlToken}`,
          Origin: 'http://localhost:3000',
        },
      })
      expect(allowedOrigin.status).toBe(200)
      expect(allowedOrigin.headers.get('access-control-allow-origin')).toBe('http://localhost:3000')

      await page.getByText('Regenerate tokens', { exact: false }).click()
      const storedRegenerated = await waitForSqliteStringChange(databasePath, 'openAPI.token', storedControlToken)
      await expect.poll(() => readAppToken('openAPI.token')).not.toBe(controlToken)
      const regenerated = await readAppToken('openAPI.token')
      expect(storedRegenerated).toMatch(/^fmd-secret:v1:/)
      expect(storedRegenerated).not.toContain(regenerated)

      const oldTokenRequest = await fetch(`${base}/status`, {
        headers: { Authorization: `Bearer ${controlToken}` },
      })
      expect(oldTokenRequest.status).toBe(401)

      const newTokenRequest = await fetch(`${base}/status`, {
        headers: { Authorization: `Bearer ${regenerated}` },
      })
      expect(newTokenRequest.status).toBe(200)

      await page.locator('label[for="setting_open_api_enable"]').click()
      await waitForSqliteSetting(databasePath, 'openAPI.enable', value => value === false)
      await waitForServerDown(`${base}/status`)
    } finally {
      await launched.close()
      cleanupUserDataDir(launched.userDataDir)
    }
  })
})
