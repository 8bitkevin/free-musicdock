import path from 'node:path'
import { existsSync, mkdirSync, renameSync } from 'fs'
import { app, shell, screen, nativeTheme, dialog } from 'electron'
import log from 'electron-log/node'
import { URL_SCHEME_RXP } from '@common/constants'
import { getProxy, getTheme, initHotKey, initSetting, parseEnvParams } from './utils'
import { navigationUrlWhiteList } from '@common/config'
import defaultSetting from '@main/defaultSetting'
import { isExistWindow as isExistMainWindow, showWindow as showMainWindow } from './modules/winMain'
import { createAppEvent, createDislikeEvent, createListEvent } from '@main/event'
import { isMac } from '@common/utils/node'
import createWorkers from './worker'
import { openDirInExplorer } from '@common/utils/electron'
import { setProxyByHost } from '@common/utils/request'
import { parseAppEnv } from '@shared/env'
import { isAllowedAppNavigation, isExternalNavigation } from '@shared/navigation'
import { flushSettings, initV3Database } from './utils/v3db'

const appEnv = parseAppEnv(process.env)

export const initGlobalData = () => {
  const envParams = parseEnvParams()
  // envParams.cmdParams.dt = !!envParams.cmdParams.dt

  global.envParams = {
    cmdParams: envParams.cmdParams,
    deeplink: envParams.deeplink,
  }
  global.fmd = {
    inited: false,
    isSkipTrayQuit: false,
    // mainWindowClosed: true,
    event_app: createAppEvent(),
    event_list: createListEvent(),
    event_dislike: createDislikeEvent(),
    appSetting: defaultSetting,
    worker: createWorkers(),
    hotKey: {
      enable: true,
      config: {
        local: {
          enable: false,
          keys: {},
        },
        global: {
          enable: false,
          keys: {},
        },
      },
      state: new Map(),
    },
    theme: {
      shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
      theme: {
        id: '',
        name: '',
        isDark: false,
        colors: {},
      },
    },
    player_status: {
      status: 'stoped',
      name: '',
      singer: '',
      albumName: '',
      picUrl: '',
      progress: 0,
      duration: 0,
      playbackRate: 1,
      lyricLineText: '',
      lyricLineAllText: '',
      lyric: '',
      tlyric: '',
      rlyric: '',
      fmdlyric: '',
      collect: false,
      volume: 0,
      mute: false,
    },
  }

  global.staticPath = appEnv.isProd ? path.join(__dirname, 'static') : webpackStaticPath
}

/**
 * 申请单实例锁。必须早于 `initGlobalData()` 等任何会创建 worker 或窗口的初始化调用，
 * 否则第二个实例会在退出流程中与 worker 线程初始化竞争，直接触发 SIGSEGV。
 * @returns 是否拿到锁；未拿到时调用方必须跳过全部初始化并只做优雅退出
 */
export const initSingleInstanceHandle = () => {
  // 单例应用程序
  if (!app.requestSingleInstanceLock()) return false

  app.on('second-instance', (event, argv, cwd) => {
    if (isExistMainWindow()) {
      const envParams = parseEnvParams(argv)
      if (envParams.deeplink) {
        global.envParams.deeplink = envParams.deeplink
        global.fmd.event_app.deeplink(global.envParams.deeplink)
        return
      }
      if (envParams.cmdParams.hidden !== true) {
        showMainWindow()
      }
    } else {
      app.quit()
    }
  })

  return true
}

export const applyElectronEnvParams = () => {
  // Is disable hardware acceleration
  if (global.envParams.cmdParams.dha) app.disableHardwareAcceleration()
  if (global.envParams.cmdParams.dhmkh) app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling')

  // https://github.com/electron/electron/issues/22691
  app.commandLine.appendSwitch('wm-window-animations-disabled')

  // proxy
  if (global.envParams.cmdParams['proxy-server']) {
    app.commandLine.appendSwitch('proxy-server', global.envParams.cmdParams['proxy-server'])
    app.commandLine.appendSwitch('proxy-bypass-list', global.envParams.cmdParams['proxy-bypass-list'] ?? '<local>')
  }
}

export const setUserDataPath = () => {
  // windows平台下如果应用目录下存在 portable 文件夹则将数据存在此文件下
  if (process.platform == 'win32') {
    const portablePath = path.join(path.dirname(app.getPath('exe')), '/portable')
    if (existsSync(portablePath)) {
      app.setPath('appData', portablePath)
      const appDataPath = path.join(portablePath, '/userData')
      if (!existsSync(appDataPath)) mkdirSync(appDataPath)
      app.setPath('userData', appDataPath)
    }
  }

  const userDataPath = app.getPath('userData')
  global.fmdDataPath = path.join(userDataPath, 'Data')
  if (!existsSync(global.fmdDataPath)) mkdirSync(global.fmdDataPath)
}

export const registerDeeplink = (startApp: () => void) => {
  if (!appEnv.isProd && process.platform === 'win32') {
    // Set the path of electron.exe and your app.
    // These two additional parameters are only available on windows.
    // console.log(process.execPath, process.argv)
    app.setAsDefaultProtocolClient('freemusicdock', process.execPath, process.argv.slice(1))
  } else {
    app.setAsDefaultProtocolClient('freemusicdock')
  }

  // deep link
  app.on('open-url', (event, url) => {
    if (!URL_SCHEME_RXP.test(url)) return
    event.preventDefault()
    global.envParams.deeplink = url
    if (isExistMainWindow()) {
      if (global.envParams.deeplink) global.fmd.event_app.deeplink(global.envParams.deeplink)
      else showMainWindow()
    } else {
      startApp()
    }
  })
}

export const listenerAppEvent = (startApp: () => void) => {
  // 退出前尽最大努力 flush 设置；不阻止退出，避免阻塞 Electron/测试的关闭流程。
  app.on('will-quit', () => {
    void flushSettings()
  })

  const isAllowedNavigation = (url: string): boolean => isAllowedAppNavigation(url, {
    devUrl: process.env.ELECTRON_RENDERER_URL,
    whitelist: navigationUrlWhiteList,
  })
  const blockNavigation = (event: Electron.Event, navigationUrl: string) => {
    if (isAllowedNavigation(navigationUrl)) return
    event.preventDefault()
    if (isExternalNavigation(navigationUrl)) void shell.openExternal(navigationUrl)
  }
  app.on('web-contents-created', (event, contents) => {
    contents.on('will-navigate', (event, navigationUrl) => {
      blockNavigation(event, navigationUrl)
    })
    contents.on('will-redirect', (event, navigationUrl) => {
      blockNavigation(event, navigationUrl)
    })
    contents.setWindowOpenHandler(({ url }) => {
      if (!/^devtools/.test(url) && /^https?:\/\//.test(url)) {
        void shell.openExternal(url)
      }
      return { action: 'deny' }
    })
    contents.on('will-attach-webview', (event, webPreferences, params) => {
      // Strip away preload scripts if unused or verify their location is legitimate
      delete webPreferences.preload
      // delete webPreferences.preloadURL

      // Disable Node.js integration
      webPreferences.nodeIntegration = false

      // Verify URL being loaded
      const src = params.src
      if (src == null || !navigationUrlWhiteList.some(url => url.test(src))) {
        event.preventDefault()
      }
    })

    // disable create dictionary
    contents.session.setSpellCheckerDictionaryDownloadURL('http://0.0.0.0')
  })

  app.on('activate', () => {
    if (isExistMainWindow()) {
      showMainWindow()
    } else {
      startApp()
    }
  })

  app.on('before-quit', () => {
    global.fmd.isSkipTrayQuit = true
  })
  app.on('window-all-closed', () => {
    if (isMac) return

    app.quit()
  })

  const initScreenParams = () => {
    global.envParams.workAreaSize = screen.getPrimaryDisplay().workAreaSize
  }
  app.on('ready', () => {
    screen.on('display-metrics-changed', initScreenParams)
    initScreenParams()
  })

  nativeTheme.addListener('updated', () => {
    const shouldUseDarkColors = nativeTheme.shouldUseDarkColors
    if (shouldUseDarkColors == global.fmd.theme.shouldUseDarkColors) return
    global.fmd.theme.shouldUseDarkColors = shouldUseDarkColors
    global.fmd?.event_app.system_theme_change(shouldUseDarkColors)
  })

  const setProxy = () => {
    const proxy = getProxy()
    if (proxy) {
      setProxyByHost(proxy.host, proxy.port ? String(proxy.port) : undefined)
    } else setProxyByHost()
  }
  global.fmd.event_app.on('updated_config', (keys, setting) => {
    if (keys.includes('network.proxy.enable') || (global.fmd.appSetting['network.proxy.enable'] && keys.some(k => k.includes('network.proxy.')))) {
      setProxy()
    }

    if (keys.includes('player.volume')) {
      global.fmd.event_app.player_status({ volume: Math.trunc(setting['player.volume']! * 100) })
    }
    if (keys.includes('player.isMute')) {
      global.fmd.event_app.player_status({ mute: setting['player.isMute'] })
    }
  })
  global.fmd.event_app.on('app_inited', () => {
    setProxy()
    global.fmd.event_app.player_status({ volume: Math.trunc(global.fmd.appSetting['player.volume'] * 100) })
    global.fmd.event_app.player_status({ mute: global.fmd.appSetting['player.isMute'] })
  })
}

const initTheme = () => {
  global.fmd.theme = getTheme()
  const themeConfigKeys = ['theme.id', 'theme.lightId', 'theme.darkId']
  global.fmd.event_app.on('updated_config', (keys) => {
    let requireUpdate = false
    for (const key of keys) {
      if (themeConfigKeys.includes(key)) {
        requireUpdate = true
        break
      }
    }
    if (requireUpdate) {
      global.fmd.theme = getTheme()
      global.fmd.event_app.theme_change()
    }
  })
  global.fmd.event_app.on('system_theme_change', () => {
    if (global.fmd.appSetting['theme.id'] == 'auto') {
      global.fmd.theme = getTheme()
      global.fmd.event_app.theme_change()
    }
  })
}

const backupDB = (backupPath: string) => {
  const dbPath = path.join(global.fmdDataPath, 'free-musicdock.db')
  try {
    renameSync(dbPath, backupPath)
  } catch {}
  try {
    renameSync(`${dbPath}-wal`, `${backupPath}-wal`)
  } catch {}
  try {
    renameSync(`${dbPath}-shm`, `${backupPath}-shm`)
  } catch {}
  openDirInExplorer(backupPath)
}

let isInitialized = false
export const initAppSetting = async() => {
  if (!global.fmd.inited) {
    const config = initHotKey()
    global.fmd.hotKey.config.local = config.local
    global.fmd.hotKey.config.global = config.global
    global.fmd.inited = true
  }

  if (!isInitialized) {
    let dbFileExists = await global.fmd.worker.dbService.init(global.fmdDataPath)
    if (dbFileExists === null) {
      const backupPath = path.join(global.fmdDataPath, `free-musicdock.db.${Date.now()}.bak`)
      dialog.showMessageBoxSync({
        type: 'warning',
        message: 'Database verify failed',
        detail: `数据库表结构校验失败，我们将把有问题的数据库备份到：${backupPath}\n若此问题导致你的数据丢失，你可以尝试从备份文件找回它们。\n\nThe database table structure verification failed, we will back up the problematic database to: ${backupPath}\nIf this problem causes your data to be lost, you can try to retrieve them from the backup file.`,
      })
      backupDB(backupPath)
      dbFileExists = await global.fmd.worker.dbService.init(global.fmdDataPath)
    }
    try {
      await initV3Database(global.fmdDataPath)
    } catch (err) {
      // v3 初始化/自动迁移失败时回退 JSON Store，但必须让用户知道数据能力已降级。
      log.warn('[database] v3 initialization failed', err)
      dialog.showMessageBoxSync({
        type: 'warning',
        message: '数据库升级失败，已启用兼容模式',
        detail: 'SQLite 数据库初始化失败，部分列表、历史或同步功能可能不可用。敏感凭据不会写入 JSON 降级文件。请在“设置 → 诊断”中检查数据库状态并备份数据后再重试。\n\n'
          + (err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500)),
      })
    }
    global.fmd.appSetting = (await initSetting()).setting
    initTheme()
    if (envParams.cmdParams.dt == null) envParams.cmdParams.dt = !global.fmd.appSetting['common.transparentWindow']
  }
  // global.fmd.theme = getTheme()

  isInitialized ||= true
}

export const quitApp = () => {
  global.fmd.isSkipTrayQuit = true
  app.quit()
}
