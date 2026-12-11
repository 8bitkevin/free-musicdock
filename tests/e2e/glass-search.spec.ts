import { expect, test } from './helpers'

test.describe('Glass search page', () => {
  test('搜索框与筛选使用玻璃材质，切换类型写回路由', async({ launched }) => {
    const { page } = launched

    await expect(page.locator('#toolbar .fmd-glass')).toBeVisible()
    await expect(page.locator('#view .fmd-glass-surface')).toBeVisible()

    // 未导入自定义音源时应给出明确播放提示，而不是静默失败
    await expect(page.locator('#source-empty-hint')).toBeVisible()
    await expect(page.locator('#source-empty-hint')).toContainText('No music source')

    const groups = page.locator('#view [role="radiogroup"]')
    await expect(groups).toHaveCount(2)
    const typeGroup = groups.nth(1)
    await typeGroup.getByRole('radio').nth(1).click()

    await expect.poll(async() => page.evaluate(() => window.location.hash)).toContain('type=songlist')
  })
})
