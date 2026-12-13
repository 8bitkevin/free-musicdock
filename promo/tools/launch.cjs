// Launch an isolated Free MusicDock instance (temp user-data dir; never touches the real profile).
const { createRequire } = require('module')
const fs = require('fs')
const os = require('os')
const path = require('path')
// The repo root: this file lives in <repo>/promo/tools; electron and playwright come from the repo's dependencies.
const ROOT = process.env.FMD_ROOT || path.resolve(__dirname, '..', '..')
const req = createRequire(ROOT + '/package.json')
const electronPath = req('electron')
const { _electron: electron } = req('playwright')

const SETTINGS_FILE = 'config_v2.json'
const SETTINGS_VERSION = '2.1.0'

async function launch(opts = {}) {
  const userDataDir = opts.userDataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'fmd-promo-data-'))
  const setting = {
    version: SETTINGS_VERSION,
    'common.isAgreePact': true,
    'common.langId': 'zh-cn',
    'common.showChangeLog': false,
    'common.tryAutoUpdate': false,
    'common.windowSizeId': 6,
    'download.enable': true,
    ...(opts.setting || {}),
  }
  if (opts.seed !== false) {
    fs.mkdirSync(path.join(userDataDir, 'Data'), { recursive: true })
    fs.writeFileSync(path.join(userDataDir, 'Data', SETTINGS_FILE), JSON.stringify({ version: SETTINGS_VERSION, setting }, null, 2))
  }
  const env = { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    executablePath: electronPath,
    args: [
      '.',
      `--user-data-dir=${userDataDir}`,
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--mute-audio',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      ...(opts.args || []),
    ],
    cwd: ROOT,
    env,
    timeout: 90_000,
  })
  const page = await app.firstWindow({ timeout: 60_000 })
  await page.waitForLoadState('domcontentloaded')
  await page.waitForFunction(() => Boolean(window.fmdData?.appSetting), undefined, { timeout: 60_000 })
  await page.waitForFunction(() => Array.isArray(window.fmdData?.userLists), undefined, { timeout: 60_000 })
  if (opts.offscreen !== false) {
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('renderer/index.html')) ?? BrowserWindow.getAllWindows()[0]
      const b = w.getBounds()
      w.setBounds({ x: 2600, y: 200, width: b.width, height: b.height })
    })
  }
  return { app, page, userDataDir }
}

module.exports = { launch, req, ROOT }
