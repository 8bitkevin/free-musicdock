import { expect, test } from './helpers'

test.describe('Glass form controls', () => {
  test('Switch/Slider/Input/Segmented 支持键盘与 aria', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/glass-demo'
    })
    await expect(page.locator('.glass-demo')).toBeVisible()

    const toggle = page.getByRole('switch', { name: 'Demo switch' })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(toggle).toHaveAttribute('aria-checked', 'true')

    const slider = page.getByRole('slider', { name: 'Demo slider' })
    const before = Number(await slider.inputValue())
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    expect(Number(await slider.inputValue())).toBe(before + 1)

    const input = page.getByRole('textbox', { name: 'Demo input' })
    await input.fill('hello')
    await expect(input).toHaveValue('hello')
    await page.getByRole('button', { name: 'Clear input' }).click()
    await expect(input).toHaveValue('')

    const errorInput = page.getByRole('textbox', { name: 'Demo error input' })
    await expect(errorInput).toHaveAttribute('aria-invalid', 'true')
    const describedBy = await errorInput.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveText('Name is required')

    const group = page.getByRole('radiogroup', { name: 'Demo segmented' })
    const one = group.getByRole('radio', { name: 'One' })
    const two = group.getByRole('radio', { name: 'Two' })
    await one.focus()
    await page.keyboard.press('ArrowRight')
    await expect(two).toHaveAttribute('aria-checked', 'true')
    await expect(two).toBeFocused()
  })
})
