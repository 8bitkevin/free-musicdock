import { expect, test } from './helpers'

interface PerfWindow extends Window {
  __longTasks?: number[]
  __frameDeltas?: number[]
}

test.describe('Virtualized list performance', () => {
  test('10k 行仅渲染视口窗口且滚动无长任务', async({ launched }) => {
    const { page } = launched

    await page.evaluate(() => {
      window.location.hash = '#/glass-demo'
    })

    await page.getByRole('button', { name: 'Mount 10k rows' }).click()

    const container = page.locator('.glass-demo__virtual .virtualized-list')
    await expect(container).toBeVisible()
    await expect(container.locator('.glass-demo__virtual-row').first()).toBeVisible()

    const initialRows = await container.locator('.glass-demo__virtual-row').count()
    expect(initialRows).toBeGreaterThan(0)
    expect(initialRows, '初始只渲染视口窗口').toBeLessThan(60)

    await page.evaluate(() => {
      const target = window as PerfWindow
      target.__longTasks = []
      target.__frameDeltas = []
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) target.__longTasks?.push(entry.duration)
      })
      observer.observe({ entryTypes: ['longtask'] })
    })

    await page.evaluate(async() => {
      const el = document.querySelector<HTMLElement>('.glass-demo__virtual .virtualized-list')
      const target = window as PerfWindow
      if (!el) return
      let running = true
      let last = 0
      const loop = (now: number) => {
        if (last) target.__frameDeltas?.push(now - last)
        last = now
        if (running) requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
      for (let step = 0; step < 60; step++) {
        el.scrollTop = step * 6000
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      }
      running = false
    })
    await page.waitForTimeout(200)

    const metrics = await page.evaluate(() => {
      const target = window as PerfWindow
      return {
        longTasks: target.__longTasks ?? [],
        frameDeltas: target.__frameDeltas ?? [],
      }
    })

    const maxLongTask = Math.max(0, ...metrics.longTasks)
    expect(maxLongTask, `长任务列表: ${metrics.longTasks.join(', ')}`).toBeLessThan(50)

    const averageFrame = metrics.frameDeltas.reduce((sum, delta) => sum + delta, 0) / Math.max(1, metrics.frameDeltas.length)
    // CI 的共享 runner 无法稳定达到 60fps，放宽到 25ms；本机仍按 16.9ms 校验
    const frameBudget = process.env.CI ? 25 : 16.9
    expect(averageFrame, `平均帧间隔: ${averageFrame.toFixed(2)}ms`).toBeLessThan(frameBudget)
    const afterScrollRows = await container.locator('.glass-demo__virtual-row').count()
    expect(afterScrollRows, '滚动后仍只渲染视口窗口').toBeLessThan(60)
  })
})
