import { expect, test } from './helpers'

test.describe('csp 与导航白名单', () => {
  test('生产 CSP 生效且非白名单导航被阻止', async({ launched }) => {
    const { page } = launched

    const csp = await page.evaluate(() => {
      return document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? ''
    })
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toContain('unsafe-eval')

    const before = page.url()
    await page.evaluate(() => {
      window.location.href = 'file:///etc/passwd'
    })
    await page.waitForTimeout(500)
    expect(page.url()).toBe(before)
  })
})
