import { expect, test } from './helpers'

// 播放依赖用户导入的自定义音源脚本与真实网络，默认跳过。
// 本地验证：FMD_E2E_PLAYBACK=1 FMD_E2E_SEARCH_TEXT=周杰伦 npm run test:e2e
const playbackEnabled = Boolean(process.env.FMD_E2E_PLAYBACK)
const searchText = process.env.FMD_E2E_SEARCH_TEXT ?? 'Jay Chou'

type FmdWindow = { fmdData?: { playedList?: unknown[] } }

const playedCount = async(page: import('playwright').Page): Promise<number> => {
  return page.evaluate(() => {
    return (window as unknown as FmdWindow).fmdData?.playedList?.length ?? 0
  })
}

test.describe('播放冒烟（需要自定义音源）', () => {
  test.skip(!playbackEnabled, '设置 FMD_E2E_PLAYBACK=1 且已导入自定义音源后运行')

  test('搜索、播放、切歌与歌词页', async({ launched }) => {
    const { page } = launched
    const input = page.locator('#toolbar input')

    await input.fill(searchText)
    await input.press('Enter')

    const firstItem = page.locator('.list-item').first()
    await expect(firstItem).toBeVisible({ timeout: 30_000 })
    const name = (await firstItem.locator('.list-item-cell.name span.name').innerText()).trim()

    await firstItem.dblclick()

    await expect(page.locator('#player')).toContainText(name, { timeout: 30_000 })
    await expect(page.locator('#player [aria-label="Pause"]')).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => playedCount(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(1)

    await page.locator('#player [aria-label="Next"]').click()
    await expect.poll(() => playedCount(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(2)

    await page.locator('#player [aria-label*="Playback detail"]').click()
    await expect(page.locator('.description')).toContainText('Title:', { timeout: 15_000 })
    await expect(page.locator('.lyric')).toBeVisible()
  })
})
