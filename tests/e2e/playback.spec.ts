import { expect, test } from './helpers'

// 播放依赖真实网络与本地取流服务（127.0.0.1:3527）。
// 本地验证：FMD_E2E_PLAYBACK=1 FMD_E2E_SEARCH_TEXT=周杰伦 npm run test:e2e
const playbackEnabled = Boolean(process.env.FMD_E2E_PLAYBACK)
const searchText = process.env.FMD_E2E_SEARCH_TEXT ?? 'Jay Chou'

test.describe('播放冒烟（需要真实网络）', () => {
  test.skip(!playbackEnabled, '设置 FMD_E2E_PLAYBACK=1 后运行')

  test('搜索、播放、切歌与歌词页', async({ launched }) => {
    const { page } = launched
    const input = page.locator('#toolbar input')

    await input.fill(searchText)
    await page.getByRole('radio', { name: 'Kuwo' }).click()
    await input.press('Enter')

    const firstItem = page.locator('.list-item').first()
    await expect(firstItem).toBeVisible({ timeout: 30_000 })
    const name = (await firstItem.locator('.list-item-cell.name span.name').innerText()).trim()

    await firstItem.dblclick()

    const player = page.locator('#player')
    await expect(player).toContainText(name, { timeout: 30_000 })
    await expect(player.locator('[aria-label="Pause"]')).toBeVisible({ timeout: 30_000 })
    await expect.poll(async() => {
      const text = await player.innerText()
      const time = text.match(/(\d{2}:\d{2})/)?.[1] ?? '00:00'
      return time
    }, { timeout: 30_000 }).not.toBe('00:00')

    await player.locator('[aria-label="Next"]').click()

    await player.locator('[aria-label*="Playback detail"]').click()
    await expect(page.locator('.description')).toContainText('Title:', { timeout: 15_000 })
    await expect(page.locator('.lyric')).toBeVisible()
  })
})
