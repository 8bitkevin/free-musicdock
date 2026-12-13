import { expect, test } from './helpers'

test.describe('Glass my list page', () => {
  test('我的列表侧栏使用玻璃面板与图标按钮', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/list?id=default'
    })

    const sidebar = page.locator('#my-list > .fmd-subsidebar').first()
    await expect(sidebar).toBeVisible()

    const buttons = sidebar.locator('.glass-button')
    await expect(buttons).toHaveCount(2)
    await expect(buttons.first()).toHaveAttribute('aria-label', /.+/)
    await expect(buttons.nth(1)).toHaveAttribute('aria-label', /.+/)
  })

  test('我的列表右键菜单使用玻璃菜单并可关闭', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/list?id=default'
    })

    const defaultList = page.locator('#my-list li.default-list').first()
    await expect(defaultList).toBeVisible()
    await defaultList.dispatchEvent('contextmenu')

    const menu = page.locator('body [role="menu"][aria-label="List actions"]')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem').first()).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  })
})
