import { expect, test } from './helpers'

test.describe('Glass song list page', () => {
  test('歌单页头部使用玻璃组件并写回路由', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/songList/list?source=kw&tagId=&sortId=&page=1'
    })

    await expect(page.locator('#view .fmd-glass-surface')).toBeVisible()
    await expect(page.locator('#view .glass-button')).toBeVisible()

    const groups = page.locator('#view [role="radiogroup"]')
    await expect(groups).toHaveCount(2)
    await groups.nth(1).getByRole('radio').nth(1).click()

    await expect.poll(async() => page.evaluate(() => window.location.hash)).not.toContain('source=kw')
  })

  test('歌单详情页头部使用玻璃面板与按钮', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/songList/detail?source=kw&id=1&page=1'
    })

    const header = page.locator('#view .fmd-glass-surface').first()
    await expect(header).toBeVisible()
    await expect(header.locator('.glass-button')).toHaveCount(3)
    // 未加载到列表数据时播放/收藏按钮禁用，返回按钮仍可用
    await expect(header.getByRole('button').last()).toBeEnabled()
  })
})
