import { expect, test } from './helpers'

test.describe('Liquid Glass tokens', () => {
  test('token 可被容器覆盖，暗色与降低透明降级生效', async({ launched }) => {
    const { page } = launched

    const result = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement)
      const lightFill = rootStyle.getPropertyValue('--fmd-glass-fill').trim()
      const lightSolid = rootStyle.getPropertyValue('--fmd-surface-solid').trim()
      const transparencyWasDisabled = document.documentElement.classList.contains('disableTransparent')
      document.documentElement.classList.remove('disableTransparent')

      const container = document.createElement('div')
      container.style.setProperty('--fmd-glass-fill', 'rgb(1 2 3 / 0.5)')
      const glass = document.createElement('div')
      glass.className = 'fmd-glass'
      container.appendChild(glass)
      document.body.appendChild(container)

      const overrideFill = getComputedStyle(glass).backgroundColor

      document.documentElement.dataset.theme = 'dark'
      const darkFill = getComputedStyle(document.documentElement).getPropertyValue('--fmd-glass-fill').trim()
      document.documentElement.dataset.theme = 'light'

      document.documentElement.classList.add('disableTransparent')
      const reducedStyle = getComputedStyle(glass)
      const reducedBackdrop = reducedStyle.backdropFilter
      const reducedFill = reducedStyle.backgroundColor

      container.remove()
      document.documentElement.classList.remove('disableTransparent')
      if (transparencyWasDisabled) document.documentElement.classList.add('disableTransparent')
      document.documentElement.dataset.theme = 'light'

      return { lightFill, lightSolid, overrideFill, darkFill, reducedBackdrop, reducedFill }
    })

    expect(result.lightFill).not.toBe('')
    expect(result.lightSolid).not.toBe('')
    expect(result.overrideFill).toBe('rgba(1, 2, 3, 0.5)')
    expect(result.darkFill).not.toBe('')
    expect(result.darkFill).not.toBe(result.lightFill)
    expect(result.reducedBackdrop).toBe('none')
    expect(result.reducedFill).toBe('rgb(245, 245, 247)')
  })
})
