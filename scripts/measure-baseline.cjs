#!/usr/bin/env node
/**
 * 启动与性能基线测量脚本。
 *
 * 用法：
 *   pnpm build
 *   node scripts/measure-baseline.cjs
 *
 * 环境变量：
 *   FMD_BASELINE_RUNS          冷启动次数，默认 5
 *   FMD_BASELINE_IDLE_MS       空闲内存采样前静置时间，默认 10000
 *   FMD_BASELINE_SEARCH_RUNS   搜索采样次数，默认 8
 *   FMD_BASELINE_KEYWORDS      搜索关键词，逗号分隔
 */
const { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execSync } = require('node:child_process')
const { _electron: electron } = require('playwright')
const electronPath = require('electron')

const ROOT = path.resolve(__dirname, '..')
const RUNS = Number(process.env.FMD_BASELINE_RUNS || 5)
const IDLE_MS = Number(process.env.FMD_BASELINE_IDLE_MS || 10_000)
const SEARCH_RUNS = Number(process.env.FMD_BASELINE_SEARCH_RUNS || 8)
const SEARCH_TIMEOUT = Number(process.env.FMD_BASELINE_SEARCH_TIMEOUT || 20_000)
const KEYWORDS = (process.env.FMD_BASELINE_KEYWORDS ||
  'Jay Chou,Taylor Swift,Adele,Coldplay,Eminem,Bruno Mars,Ariana Grande,Ed Sheeran,Billie Eilish,Queen')
  .split(',')
  .map(item => item.trim())
  .filter(Boolean)

const SETTINGS_VERSION = '2.1.0'

const createUserDataDir = () => mkdtempSync(path.join(os.tmpdir(), 'fmd-baseline-'))

const seedSettings = (userDataDir) => {
  const dataDir = path.join(userDataDir, 'Data')
  mkdirSync(dataDir, { recursive: true })
  writeFileSync(path.join(dataDir, 'config_v2.json'), JSON.stringify({
    version: SETTINGS_VERSION,
    setting: {
      version: SETTINGS_VERSION,
      'common.isAgreePact': true,
      'common.langId': 'en-us',
      'common.tryAutoUpdate': false,
    },
  }))
}

const waitForInteractive = async(page) => {
  await page.waitForLoadState('domcontentloaded')
  await page.waitForFunction(() => {
    return Boolean(window.fmdData?.appSetting)
  }, undefined, { timeout: 60_000 })
  await page.locator('#toolbar input').waitFor({ state: 'visible', timeout: 60_000 })
}

const waitForDataReady = async(page) => {
  await page.waitForFunction(() => Array.isArray(window.fmdData?.userLists), undefined, { timeout: 60_000 })
}

const readMetrics = async(app) => {
  return app.evaluate(({ app }) => {
    const processes = app.getAppMetrics().map(item => ({
      type: item.type,
      pid: item.pid,
      workingSetKB: item.memory.workingSetSize,
    }))
    return {
      version: app.getVersion(),
      electron: process.versions.electron ?? null,
      processes,
      totalWorkingSetKB: processes.reduce((sum, item) => sum + item.workingSetKB, 0),
    }
  })
}

const measureSearch = async(page) => {
  const durations = []
  let failures = 0
  const input = page.locator('#toolbar input')

  for (let i = 0; i < SEARCH_RUNS; i++) {
    const keyword = KEYWORDS[i % KEYWORDS.length]

    // 清空当前结果，确保下一次可见结果来自新的搜索
    await input.fill('')
    await input.press('Enter')
    await page.waitForFunction(() => document.querySelectorAll('.list-item').length === 0, undefined, { timeout: 10_000 })

    const startedAt = Date.now()
    await input.fill(keyword)
    await input.press('Enter')
    try {
      await page.locator('.list-item').first().waitFor({ state: 'visible', timeout: SEARCH_TIMEOUT })
      durations.push({ keyword, ms: Date.now() - startedAt })
    } catch {
      failures++
    }
  }

  return { durations, failures }
}

const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[index]
}

const summarize = (values) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return {
    min: sorted[0],
    median: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1],
  }
}

const getCommit = () => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

const main = async() => {
  if (!existsSync(path.join(ROOT, 'dist', 'main.js'))) {
    throw new Error('dist/main.js 不存在，请先执行 pnpm build')
  }

  const coldStarts = []
  const idleMemory = []
  let appVersion = null
  let electronVersion = null
  let search = { durations: [], failures: 0 }

  for (let run = 0; run < RUNS; run++) {
    const userDataDir = createUserDataDir()
    seedSettings(userDataDir)

    let app
    try {
      const startedAt = Date.now()
      app = await electron.launch({
        executablePath: electronPath,
        args: [
          '.',
          `--user-data-dir=${userDataDir}`,
          '--disable-gpu',
          '--no-sandbox',
          '--disable-dev-shm-usage',
        ],
        cwd: ROOT,
        env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
        timeout: 60_000,
      })
      const page = await app.firstWindow({ timeout: 60_000 })
      await waitForInteractive(page)
      coldStarts.push(Date.now() - startedAt)

      await waitForDataReady(page)
      await page.waitForTimeout(IDLE_MS)
      const metrics = await readMetrics(app)
      appVersion = metrics.version
      electronVersion = metrics.electron
      idleMemory.push({
        totalWorkingSetMB: Math.round(metrics.totalWorkingSetKB / 1024 * 10) / 10,
        processes: metrics.processes,
      })

      if (run === 0) search = await measureSearch(page)
    } finally {
      if (app) await app.close().catch(() => {})
      rmSync(userDataDir, { recursive: true, force: true })
    }
  }

  const result = {
    measuredAt: new Date().toISOString(),
    commit: getCommit(),
    environment: {
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpu: os.cpus()[0]?.model ?? null,
      cpuCount: os.cpus().length,
      totalMemoryGB: Math.round(os.totalmem() / 1024 ** 3 * 10) / 10,
      node: process.version,
      electron: electronVersion,
      appVersion,
    },
    coldStartMs: coldStarts,
    coldStartSummary: summarize(coldStarts),
    idleMemory,
    idleMemorySummaryMB: {
      median: percentile(idleMemory.map(item => item.totalWorkingSetMB), 50),
      p95: percentile(idleMemory.map(item => item.totalWorkingSetMB), 95),
    },
    search: {
      samples: search.durations,
      failures: search.failures,
      summary: summarize(search.durations.map(item => item.ms)),
    },
    playbackSwitch: {
      skipped: true,
      reason: '切歌耗时需要先导入自定义音源以获取播放链接，将在提供测试音源后补充',
    },
  }

  console.log(JSON.stringify(result, null, 2))
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
