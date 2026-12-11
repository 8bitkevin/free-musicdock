import { expect, test } from './helpers'

test.describe('Glass leaderboard page', () => {
  test('排行榜页音源切换使用玻璃按钮与菜单', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/leaderboard?source=kw&boardId='
    })

    const trigger = page.locator('#view .fmd-glass-surface .glass-button').first()
    await expect(trigger).toBeVisible()

    await trigger.click()
    const menu = page.locator('body [role="menu"]')
    await expect(menu).toBeVisible()

    const items = menu.getByRole('menuitem')
    await expect(items.first()).toBeVisible()
    await expect.poll(async() => items.count()).toBeGreaterThan(1)

    await items.nth(1).click()
    await expect(menu).toBeHidden()
    await expect.poll(async() => page.evaluate(() => window.location.hash)).not.toContain('source=kw')
  })
})
