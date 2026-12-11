import { expect, test } from './helpers'

test.describe('Accessibility', () => {
  test('设置页分区导航支持键盘切换', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/setting'
    })

    const toc = page.locator('#view .fmd-glass-surface').first()
    const tabs = toc.getByRole('tab')
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')

    await tabs.first().focus()
    await page.keyboard.press('ArrowDown')
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.nth(1)).toBeFocused()

    await page.keyboard.press('End')
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.last()).toBeFocused()
  })

  test('我的列表支持键盘切换列表', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/list?id=default'
    })

    const loveList = page.locator('#my-list li.default-list').nth(1)
    await expect(loveList).toHaveAttribute('role', 'button')
    await loveList.focus()
    await page.keyboard.press('Enter')

    await expect.poll(async() => page.evaluate(() => window.location.hash)).toContain('id=love')
  })

  test('主要页面没有缺少无障碍名称的图标按钮', async({ launched }) => {
    const { page } = launched
    const pages = [
      '#/setting',
      '#/download',
      '#/list?id=default',
      '#/leaderboard?source=kw&boardId=',
      '#/songList/list?source=kw&tagId=&sortId=&page=1',
    ]

    for (const hash of pages) {
      await page.evaluate(path => {
        window.location.hash = path
      }, hash)
      await page.waitForTimeout(300)

      const unlabeled = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('#view button'))
          .filter(button => !button.textContent?.trim() && !button.getAttribute('aria-label') && !button.getAttribute('title'))
          .length
      })
      expect(unlabeled, `${hash} 存在缺少 aria-label 的按钮`).toBe(0)
    }
  })
})
