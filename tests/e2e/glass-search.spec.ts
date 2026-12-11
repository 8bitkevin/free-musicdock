import { expect, test } from './helpers'

test.describe('Glass search page', () => {
  test('搜索框与筛选使用玻璃材质，切换类型写回路由', async({ launched }) => {
    const { page } = launched

    await expect(page.locator('#toolbar .fmd-glass')).toBeVisible()
    await expect(page.locator('#view .fmd-glass-surface')).toBeVisible()

    // 内置本地取流服务可用时不应再显示空音源提示
    await expect(page.locator('#source-empty-hint')).toHaveCount(0)

    const groups = page.locator('#view [role="radiogroup"]')
    await expect(groups).toHaveCount(2)
    const typeGroup = groups.nth(1)
    await typeGroup.getByRole('radio').nth(1).click()

    await expect.poll(async() => page.evaluate(() => window.location.hash)).toContain('type=songlist')
  })
})
