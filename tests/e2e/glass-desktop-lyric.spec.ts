import { test } from '@playwright/test'
import { cleanupUserDataDir, expect, launchApp } from './helpers'

test('桌面歌词使用单层玻璃、可访问控件并保留锁定行为', async() => {
  const launched = await launchApp({
    setting: {
      'common.langId': 'zh-cn',
      'theme.id': 'black',
      'desktopLyric.enable': true,
      'desktopLyric.isLock': false,
      'desktopLyric.isAlwaysOnTop': false,
      'desktopLyric.isShowTaskbar': true,
      'desktopLyric.audioVisualization': false,
      'desktopLyric.width': 760,
      'desktopLyric.height': 160,
      'desktopLyric.x': 100,
      'desktopLyric.y': 100,
      'desktopLyric.style.fontSize': 28,
    },
  })

  try {
    await expect.poll(() => {
      return launched.app.windows().some(page => page.url().includes('renderer-lyric/index.html'))
    }, { timeout: 15_000 }).toBe(true)

    const lyricPage = launched.app.windows().find(page => page.url().includes('renderer-lyric/index.html'))
    if (!lyricPage) throw new Error('desktop lyric window not found')
    await lyricPage.waitForLoadState('domcontentloaded')

    // 通过渲染侧能力与专用桥验证隔离效果。
    await expect(lyricPage.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /script-src 'self'/)
    await expect(lyricPage.locator('script:not([src])')).toHaveCount(0)
    expect(await lyricPage.evaluate(() => ({
      processType: typeof process,
      requireType: typeof require,
      bridgeKeys: Object.keys(window.fmd),
    }))).toEqual({
      processType: 'undefined',
      requireType: 'undefined',
      bridgeKeys: ['ipc'],
    })
    expect(await lyricPage.evaluate(() => {
      try {
        window.fmd.ipc.send('winMain_close')
        return false
      } catch {
        return true
      }
    })).toBe(true)

    const main = lyricPage.locator('#main')
    await expect(main).toBeVisible()
    await expect(main).toHaveCSS('border-radius', '24px')
    await expect(lyricPage.locator('body')).toHaveCSS('opacity', '1')
    await expect(lyricPage.locator('html')).toHaveAttribute('data-theme', 'dark')
    expect(await main.evaluate(element => getComputedStyle(element).backdropFilter)).toContain('blur')

    await main.hover()
    const buttons = lyricPage.locator('.control-bar button')
    await expect(buttons).toHaveCount(8)
    expect(await lyricPage.locator('.control-bar > div').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')

    for (let index = 0; index < 8; index++) {
      await expect(buttons.nth(index)).toBeVisible()
      await expect(buttons.nth(index)).toHaveCSS('width', '28px')
      await expect(buttons.nth(index)).toHaveCSS('height', '28px')
    }

    const unnamedButtons = await buttons.evaluateAll(elements => {
      return elements.filter(element => !element.getAttribute('aria-label')?.trim()).length
    })
    expect(unnamedButtons).toBe(0)

    await lyricPage.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' })
    await expect(main).toHaveCSS('backdrop-filter', 'none')
    await expect(main).toHaveCSS('transition-duration', '0s')
    await lyricPage.emulateMedia({ contrast: 'no-preference', reducedMotion: 'no-preference' })

    await buttons.nth(1).click()
    await expect(lyricPage.locator('.lyric-view')).toHaveCSS('font-size', '29px')

    await buttons.nth(6).click()
    await expect(lyricPage.locator('#container')).toHaveClass(/lock/)
    await expect(main).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  } finally {
    await launched.close()
    cleanupUserDataDir(launched.userDataDir)
  }
})
