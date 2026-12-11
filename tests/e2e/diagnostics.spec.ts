import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { SCHEMA_VERSION } from '../../src/infrastructure/sqlite/schema'
import { expect, test, waitForSqliteSetting } from './helpers'

test.describe('Diagnostics', () => {
  test('设置页展示诊断快照并可导出脱敏诊断包', async({ launched }) => {
    const { app, page, userDataDir, databasePath } = launched

    await page.evaluate(() => {
      window.location.hash = '#/setting?name=SettingDiagnostics'
    })

    const panel = page.locator('#setting-panel-SettingDiagnostics')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Free MusicDock')
    await expect(panel).toContainText(`schema v${SCHEMA_VERSION}`)

    const crashToggle = panel.getByRole('checkbox').first()
    await expect(crashToggle).toHaveAttribute('aria-checked', 'false')
    await crashToggle.click()
    await expect(crashToggle).toHaveAttribute('aria-checked', 'true')
    await waitForSqliteSetting(databasePath, 'diagnostics.crashReport', value => value === true)

    const targetPath = path.join(userDataDir, 'diagnostics.json')
    await app.evaluate(async({ dialog }, filePath) => {
      dialog.showSaveDialog = async() => ({ canceled: false, filePath })
    }, targetPath)

    await panel.getByRole('button', { name: 'Export diagnostics' }).click()
    await expect.poll(() => existsSync(targetPath), { timeout: 15_000 }).toBe(true)

    const bundle = JSON.parse(readFileSync(targetPath, 'utf8')) as {
      bundleVersion: number
      app: { version: string }
      database: { ready: boolean }
      privacy: string
    }
    expect(bundle.bundleVersion).toBe(1)
    expect(bundle.app.version).toBeTruthy()
    expect(bundle.database.ready).toBe(true)
    expect(bundle.privacy).toContain('token')
    expect(JSON.stringify(bundle)).not.toContain(userDataDir)
  })
})
