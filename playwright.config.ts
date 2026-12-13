import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  // 应用使用单实例锁，串行执行避免多个 Electron 实例互相干扰
  workers: 1,
  // CI 共享 runner 上性能采样类用例有噪声（如 glass-virtual 的帧间隔在阈值边缘抖动），
  // 重试一次：噪声过，真回归仍会连续失败
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
