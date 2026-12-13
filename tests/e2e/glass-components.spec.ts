import { expect, test } from './helpers'

test.describe('Glass components demo', () => {
  test('演示页覆盖变体，键盘焦点可见', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/glass-demo'
    })
    await expect(page.locator('.glass-demo')).toBeVisible()

    await expect(page.locator('.fmd-glass-surface')).toHaveCount(7)
    expect(await page.locator('.glass-button').count()).toBeGreaterThanOrEqual(11)

    const primary = page.locator('.glass-button--primary').first()
    await primary.focus()
    // 用键盘切换一次焦点，确保 :focus-visible 在 Linux/CI 下也生效
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    const focusState = await primary.evaluate(element => {
      const style = getComputedStyle(element)
      return {
        focused: document.activeElement === element,
        outline: style.outlineStyle,
        // v2 主按钮的填充走 --fmd-accent-grad（background-image），background-color 恒为透明
        fill: style.backgroundColor !== 'rgba(0, 0, 0, 0)' ? style.backgroundColor : style.backgroundImage,
      }
    })
    expect(focusState.focused).toBe(true)
    expect(focusState.outline).toBe('solid')
    expect(focusState.fill).not.toBe('rgba(0, 0, 0, 0)')
    expect(focusState.fill).not.toBe('none')

    await expect(page.locator('[aria-busy="true"]')).toBeVisible()
    await expect(page.locator('.glass-button:disabled').first()).toBeVisible()
    await expect(page.locator('.glass-demo .glass-button--icon[aria-label]')).toHaveCount(2)
  })
})
