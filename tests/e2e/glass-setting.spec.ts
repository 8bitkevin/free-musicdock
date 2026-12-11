import { expect, test } from './helpers'

test.describe('Glass setting page', () => {
  test('设置页分区导航使用玻璃面板并可切换', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/setting'
    })

    const toc = page.locator('#view .fmd-glass-surface').first()
    await expect(toc).toBeVisible()

    const tabs = toc.getByRole('tab')
    await expect.poll(async() => tabs.count()).toBeGreaterThan(5)
    await expect(toc.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1)

    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  })
})
