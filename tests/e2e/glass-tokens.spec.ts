import { expect, test } from './helpers'

test.describe('Liquid Glass tokens', () => {
  test('token 可被容器覆盖，降低透明度降级生效', async({ launched }) => {
    const { page } = launched

    const result = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement)
      const lightSkin = rootStyle.getPropertyValue('--fmd-glass-skin').trim()
      const lightSolid = rootStyle.getPropertyValue('--fmd-surface-solid').trim()

      const container = document.createElement('div')
      container.id = 'fmd-token-probe'
      container.style.setProperty('--fmd-glass-skin', 'rgb(1 2 3 / 0.5)')
      const glass = document.createElement('div')
      glass.className = 'fmd-glass'
      container.appendChild(glass)
      document.body.appendChild(container)

      // 探针读出 --fmd-surface-solid 的计算色，供降级断言比较
      const probe = document.createElement('div')
      probe.style.background = 'var(--fmd-surface-solid)'
      document.body.appendChild(probe)
      const solidColor = getComputedStyle(probe).backgroundColor
      probe.remove()

      document.documentElement.dataset.theme = 'dark'
      const darkSkin = getComputedStyle(document.documentElement).getPropertyValue('--fmd-glass-skin').trim()
      document.documentElement.dataset.theme = 'light'

      return { lightSkin, lightSolid, solidColor, overrideFill: getComputedStyle(glass).backgroundColor }
    })

    expect(result.lightSkin).not.toBe('')
    expect(result.lightSolid).not.toBe('')
    expect(result.overrideFill).toBe('rgba(1, 2, 3, 0.5)')
    expect(result.darkSkin).not.toBe('')
    expect(result.darkSkin).not.toBe(result.lightSkin)

    // v2 起"降低透明度"降级只走系统媒体查询（design-system §10），
    // 应用设置里的 transparentWindow 只管窗口外框，不再影响玻璃材质
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    })
    const reduced = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('#fmd-token-probe .fmd-glass')!)
      return { backdrop: style.backdropFilter, fill: style.backgroundColor }
    })
    await cdp.send('Emulation.setEmulatedMedia', { features: [] })
    await page.evaluate(() => document.getElementById('fmd-token-probe')?.remove())

    expect(result.solidColor).not.toBe('rgba(0, 0, 0, 0)')
    expect(reduced.backdrop).toBe('none')
    expect(reduced.fill).toBe(result.solidColor)
  })
})
