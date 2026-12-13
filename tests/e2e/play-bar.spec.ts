import { expect, test } from './helpers'

const queueButtonName = /播放队列|Play queue|播放佇列|재생 대기열/

test.describe('Play bar and queue', () => {
  test('7 个页面播放条一致，队列侧栏可开关且暗色生效', async({ launched }) => {
    const { page } = launched
    const playBar = page.locator('#player .fmd-glass')

    for (const route of ['#/search', '#/songList/list', '#/songList/detail', '#/leaderboard', '#/list', '#/download', '#/setting']) {
      await page.evaluate(hash => {
        window.location.hash = hash
      }, route)
      await expect(playBar).toBeVisible()
    }

    await page.evaluate(() => {
      window.location.hash = '#/search'
    })
    // 回归：进度条遮罩不得覆盖播放控制按钮，否则点击播放/暂停会被当成拖动进度
    await expect(playBar).toBeVisible()
    const maskOverlapsTransport = await page.evaluate(() => {
      const timeline = document.querySelector('#player .player-dock__timeline')
      const button = document.querySelector('#player .player-dock__transport-btn--main')
      // 进度条组件渲染出两个兄弟节点：进度条本体与透明拖拽遮罩，遮罩为后者
      const mask = timeline ? Array.from(timeline.querySelectorAll(':scope > div')).at(-1) : null
      if (!mask || !button) return true
      const maskRect = mask.getBoundingClientRect()
      const buttonRect = button.getBoundingClientRect()
      return !(
        maskRect.right <= buttonRect.left ||
        maskRect.left >= buttonRect.right ||
        maskRect.bottom <= buttonRect.top ||
        maskRect.top >= buttonRect.bottom
      )
    })
    expect(maskOverlapsTransport).toBe(false)
    const queueButton = page.getByRole('button', { name: queueButtonName })
    await expect(queueButton).toBeVisible()
    await queueButton.click()

    const sheet = page.locator('dialog.glass-sheet')
    await expect(sheet).toBeVisible()
    const panel = sheet.locator('.glass-sheet__panel')
    // v2 面板填充走 skin 渐变（background-image），background-color 恒为透明，取两者中非空的
    const readPanelFill = () => panel.evaluate(element => {
      const style = getComputedStyle(element)
      return style.backgroundColor !== 'rgba(0, 0, 0, 0)' ? style.backgroundColor : style.backgroundImage
    })
    const lightBackground = await readPanelFill()

    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark'
    })
    const darkBackground = await readPanelFill()
    expect(darkBackground).not.toBe(lightBackground)
    expect(darkBackground).not.toBe('none')

    await page.keyboard.press('Escape')
    await expect(sheet).not.toBeVisible()
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light'
    })
  })
})
