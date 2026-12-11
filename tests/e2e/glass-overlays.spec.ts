import { expect, test } from './helpers'

test.describe('Glass overlays', () => {
  test('Dialog/Sheet/Menu 使用顶层、焦点陷阱与 Esc', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/glass-demo'
    })
    await expect(page.locator('.glass-demo')).toBeVisible()

    await page.evaluate(() => {
      const legacy = document.createElement('div')
      legacy.id = 'legacy-overlay'
      legacy.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgb(255 0 0 / 0.2);pointer-events:none'
      document.body.appendChild(legacy)
    })

    const dialog = page.locator('dialog.glass-dialog')
    await page.getByRole('button', { name: 'Open dialog' }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Demo dialog')).toBeVisible()
    expect(await dialog.evaluate(element => getComputedStyle(element).zIndex)).toBe('auto')
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
    expect(await page.evaluate(() => {
      const panel = document.querySelector('.glass-dialog__panel')
      if (!panel) return false
      const rect = panel.getBoundingClientRect()
      const topmost = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return Boolean(topmost && panel.contains(topmost))
    })).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()

    const sheet = page.getByRole('dialog', { name: 'Demo sheet' })
    await page.getByRole('button', { name: 'Open sheet' }).click()
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate(element => getComputedStyle(element).zIndex)).toBe('auto')
    await page.keyboard.press('Escape')
    await expect(sheet).not.toBeVisible()

    const menu = page.getByRole('menu', { name: 'Demo menu' })
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(menu).toBeVisible()
    expect(await menu.evaluate(element => getComputedStyle(element).zIndex)).toBe('auto')
    await expect(menu.getByRole('menuitem').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(menu).not.toBeVisible()
    await expect(page.locator('.glass-demo__hint')).toHaveText('Selected: Rename')

    await page.evaluate(() => {
      document.querySelector('#legacy-overlay')?.remove()
    })
  })
})
