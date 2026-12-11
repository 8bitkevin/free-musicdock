import { cleanupUserDataDir, dismissEmptyDeviceTip, expect, launchApp, test, waitForSqliteSetting } from './helpers'

test.describe('启动冒烟', () => {
  test('主窗口加载完成且关键区域可见', async({ launched }) => {
    const { page } = launched

    await expect(page).toHaveTitle('Free MusicDock')
    await expect(page.locator('#container')).toBeVisible()
    await expect(page.locator('#left')).toBeVisible()
    await expect(page.locator('#toolbar input')).toBeVisible()
    await expect(page.locator('#view')).toBeVisible()
    await expect(page.locator('#player')).toBeVisible()
  })

  test('首次启动展示许可协议', async() => {
    const launched = await launchApp({ seedSettings: false })
    try {
      await expect(launched.page.getByText('在使用本软件前', { exact: false })).toBeVisible()
    } finally {
      await launched.close()
      cleanupUserDataDir(launched.userDataDir)
    }
  })
})

test.describe('搜索', () => {
  test('提交关键词后进入搜索结果页', async({ launched }) => {
    const { page } = launched
    const input = page.locator('#toolbar input')

    await input.fill('Jay Chou')
    await input.press('Enter')

    await expect(page).toHaveURL(/#\/search\?text=Jay\+Chou/)
    await expect(page.locator('#view')).toBeVisible()
  })
})

test.describe('设置持久化', () => {
  test('修改设置在重启后保持', async({ launched }) => {
    const { page, userDataDir, databasePath } = launched

    await dismissEmptyDeviceTip(page)
    await page.locator('#left a[href="#/setting"]').click()
    await expect(page.locator('#basic')).toBeVisible()

    const checkbox = page.locator('label[for="setting_show_animate"] [role="checkbox"]')
    await expect(checkbox).toHaveAttribute('aria-checked', 'true')

    await page.locator('label[for="setting_show_animate"]').click()
    await expect(checkbox).toHaveAttribute('aria-checked', 'false')
    await waitForSqliteSetting(databasePath, 'common.isShowAnimation', value => value === false)

    await launched.close()

    const relaunched = await launchApp({ userDataDir, seedSettings: false })
    try {
      await dismissEmptyDeviceTip(relaunched.page)
      await relaunched.page.locator('#left a[href="#/setting"]').click()
      await expect(relaunched.page.locator('#basic')).toBeVisible()
      await expect(relaunched.page.locator('label[for="setting_show_animate"] [role="checkbox"]')).toHaveAttribute('aria-checked', 'false')
    } finally {
      await relaunched.close()
    }
  })
})
