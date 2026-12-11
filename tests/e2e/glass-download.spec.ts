import { expect, test } from './helpers'

test.describe('Glass download page', () => {
  test('下载页状态筛选使用玻璃分段控件', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/download'
    })

    const header = page.locator('#view .fmd-glass-surface').first()
    await expect(header).toBeVisible()

    const group = header.getByRole('radiogroup')
    const radios = group.getByRole('radio')
    await expect(radios).toHaveCount(5)

    await radios.nth(1).click()
    await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true')
    await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'false')
  })
})
