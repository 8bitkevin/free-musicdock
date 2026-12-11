import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import electronPath from 'electron'
import { _electron as electron } from 'playwright'
import type { ElectronApplication, Page } from 'playwright'
import { test as base, expect } from '@playwright/test'

export { expect }

const ROOT = path.resolve(__dirname, '../..')
const SETTINGS_FILE = 'config_v2.json'
const SETTINGS_VERSION = '2.1.0'
const DATABASE_FILE = 'free-musicdock.db'

export interface LaunchedApp {
  app: ElectronApplication
  page: Page
  userDataDir: string
  settingsPath: string
  databasePath: string
  close(): Promise<void>
}

export interface LaunchOptions {
  userDataDir?: string
  /**
   * 是否写入初始设置。首次启动场景传 false 以保留许可协议弹窗。
   */
  seedSettings?: boolean
  setting?: Record<string, unknown>
}

export const createUserDataDir = (): string => {
  return mkdtempSync(path.join(tmpdir(), 'fmd-e2e-'))
}

export const cleanupUserDataDir = (userDataDir: string) => {
  rmSync(userDataDir, { recursive: true, force: true })
}

const writeInitialSettings = (userDataDir: string, setting: Record<string, unknown> = {}) => {
  const dataDir = path.join(userDataDir, 'Data')
  mkdirSync(dataDir, { recursive: true })
  writeFileSync(path.join(dataDir, SETTINGS_FILE), JSON.stringify({
    version: SETTINGS_VERSION,
    setting: {
      // setting 内的 version 用于跳过旧配置迁移
      version: SETTINGS_VERSION,
      'common.isAgreePact': true,
      'common.langId': 'en-us',
      'common.showChangeLog': false,
      'common.tryAutoUpdate': false,
      ...setting,
    },
  }, null, 2))
}

/**
 * 启动应用并等待主界面就绪。
 */
export const launchApp = async(options: LaunchOptions = {}): Promise<LaunchedApp> => {
  const userDataDir = options.userDataDir ?? createUserDataDir()
  if (options.seedSettings !== false) writeInitialSettings(userDataDir, options.setting)

  const env = {
    ...process.env,
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
  }
  delete env.ELECTRON_RUN_AS_NODE

  const app = await electron.launch({
    executablePath: electronPath,
    args: [
      '.',
      `--user-data-dir=${userDataDir}`,
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
    ],
    cwd: ROOT,
    env,
    timeout: 60_000,
  })

  const page = await app.firstWindow({ timeout: 60_000 })
  await page.waitForLoadState('domcontentloaded')
  // 离线环境更新检查会失败并弹出提示框，自动关闭避免遮挡后续点击
  await page.addLocatorHandler(page.getByText('获取最新版本信息失败'), async() => {
    await page
      .getByRole('heading', { name: /获取最新版本信息失败/ })
      .locator('xpath=ancestor::main/preceding-sibling::header//button[@aria-label="Close"]')
      .click()
      .catch(() => {})
  })
  await page.waitForFunction(() => {
    return Boolean((window as unknown as { fmdData?: { appSetting?: unknown } }).fmdData?.appSetting)
  }, undefined, { timeout: 60_000 })
  // 等待渲染进程完成列表数据初始化，避免在初始路由/搜索状态就绪前操作
  await page.waitForFunction(() => {
    return Array.isArray((window as unknown as { fmdData?: { userLists?: unknown } }).fmdData?.userLists)
  }, undefined, { timeout: 60_000 })
  await page.locator('#toolbar input').waitFor({ state: 'visible', timeout: 60_000 })
  // CI 环境没有音频输出设备，启动时会弹出提示框，先关闭避免遮挡后续点击
  const okButton = page.getByRole('button', { name: 'OK', exact: true })
  await okButton.waitFor({ state: 'visible', timeout: 3_000 }).then(async() => {
    await okButton.click()
    await okButton.waitFor({ state: 'hidden', timeout: 5_000 })
  }).catch(() => {})

  const close = async() => {
    await app.close().catch(() => {})
  }

  return {
    app,
    page,
    userDataDir,
    settingsPath: path.join(userDataDir, 'Data', SETTINGS_FILE),
    databasePath: path.join(userDataDir, 'Data', DATABASE_FILE),
    close,
  }
}

/**
 * 等待设置文件写入指定值。
 */
export const waitForSetting = async(settingsPath: string, key: string, value: unknown, timeout = 15_000): Promise<void> => {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    try {
      const raw = JSON.parse(readFileSync(settingsPath, 'utf8')) as { setting?: Record<string, unknown> }
      if (raw.setting?.[key] === value) return
    } catch {
      // 文件可能正在写入，继续轮询
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`timeout waiting for setting "${key}" to be ${String(value)} in ${settingsPath}`)
}

/**
 * 从 v3 SQLite 的 setting 表读取设置值。
 */
export const readSqliteSetting = (databasePath: string, key: string): unknown => {
  try {
    const db = new Database(databasePath, { readonly: true, fileMustExist: true })
    try {
      const row = db.prepare('SELECT value_json FROM setting WHERE key = ?').get(key) as { value_json: string } | undefined
      return row ? JSON.parse(row.value_json) : undefined
    } finally {
      db.close()
    }
  } catch {
    return undefined
  }
}

/**
 * 等待 SQLite 设置满足条件。
 */
export const waitForSqliteSetting = async(
  databasePath: string,
  key: string,
  predicate: (value: unknown) => boolean,
  timeout = 15_000,
): Promise<void> => {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    if (predicate(readSqliteSetting(databasePath, key))) return
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`timeout waiting for sqlite setting "${key}" in ${databasePath}`)
}

/**
 * CI 的 Linux 容器没有音频输出设备，应用启动时会弹出提示框遮挡页面。
 * 该提示只影响点击交互，这里在操作前将它关闭。
 */
export const dismissEmptyDeviceTip = async(page: Page): Promise<void> => {
  const tip = page.getByText(/audio output device is empty|音频输出设备为空/).first()
  await tip.waitFor({ state: 'visible', timeout: 3_000 }).catch(() => {})
  if (!await tip.isVisible().catch(() => false)) return
  await page.getByRole('button', { name: /^(OK|确定)$/ }).first().click({ timeout: 5_000 }).catch(() => {})
  await tip.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
}

export const test = base.extend<{ launched: LaunchedApp }>({
  launched: async({}, use) => {
    const launched = await launchApp()
    try {
      await use(launched)
    } finally {
      await launched.close()
      cleanupUserDataDir(launched.userDataDir)
    }
  },
})
