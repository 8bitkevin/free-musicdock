import { BrowserWindow, dialog, session } from 'electron'
import path from 'node:path'
import { createTaskBarButtons, getWindowSizeInfo } from './utils'
import { getOSVersion, getPlatform, isMac, isWin } from '@common/utils/node'
import { getProxy, openDevTools as handleOpenDevTools } from '@main/utils'
import { mainSend } from '@common/mainIpc'
import { sendFocus, sendTaskbarButtonClick } from './rendererEvent'
import { encodePath } from '@common/utils/electron'
import { authorizePath, authorizePaths } from '@main/modules/fs/policy'

let browserWindow: Electron.BrowserWindow | null = null

const mediaCorsSessions = new WeakSet<Electron.Session>()

/**
 * 播放器使用 `audio.crossOrigin = 'anonymous'` 以启用 Web Audio 高级音效，
 * 但部分音源 CDN 不返回 CORS 头，会导致音频加载失败（MEDIA_ELEMENT_ERROR）。
 * 这里仅对主窗口 session 的 media 资源补 `Access-Control-Allow-Origin`，不放开其他请求。
 */
const enableMediaCors = (ses: Electron.Session) => {
  if (mediaCorsSessions.has(ses)) return
  mediaCorsSessions.add(ses)
  ses.webRequest.onHeadersReceived((details, callback) => {
    if (details.resourceType !== 'media') {
      callback({})
      return
    }
    callback({
      responseHeaders: {
        ...(details.responseHeaders ?? {}),
        'Access-Control-Allow-Origin': ['*'],
      },
    })
  })
}

const winEvent = () => {
  if (!browserWindow) return

  browserWindow.on('close', event => {
    if (global.fmd.isSkipTrayQuit || !global.fmd.appSetting['tray.enable']) {
      browserWindow!.setProgressBar(-1)
      // global.fmd.mainWindowClosed = true
      global.fmd.event_app.main_window_close()
      return
    }

    event.preventDefault()
    browserWindow!.hide()
  })

  browserWindow.on('closed', () => {
    // global.fmd.mainWindowClosed = true
    browserWindow = null
  })

  // browserWindow.on('restore', () => {
  //   browserWindow.webContents.send('restore')
  // })
  browserWindow.on('focus', () => {
    sendFocus()
    global.fmd.event_app.main_window_focus()
  })

  browserWindow.on('blur', () => {
    global.fmd.event_app.main_window_blur()
  })
  browserWindow.on('enter-full-screen', () => {
    global.fmd.event_app.main_window_fullscreen(true)
  })
  browserWindow.on('leave-full-screen', () => {
    global.fmd.event_app.main_window_fullscreen(false)

    // macOS needs here to set resizable to false after exiting full screen
    if (isMac) {
      if (browserWindow?.resizable) {
        browserWindow.setResizable(false)
      }
    }
  })

  // https://github.com/electron/electron/issues/48859
  let isWindowShown = false
  const win = browserWindow
  const showWindowHandle = () => {
    if (isWindowShown || browserWindow !== win) return
    isWindowShown = true
    if (!global.envParams.cmdParams.hidden) {
      showWindow()
      setThumbarButtons()
    }
    global.fmd.event_app.main_window_ready_to_show()
  }
  browserWindow.once('ready-to-show', showWindowHandle)

  browserWindow.on('show', () => {
    global.fmd.event_app.main_window_show()

    // 修复隐藏窗口后再显示时任务栏按钮丢失的问题
    setThumbarButtons()
  })
  browserWindow.on('hide', () => {
    global.fmd.event_app.main_window_hide()
  })
}


export const createWindow = () => {
  closeWindow()
  const windowSizeInfo = getWindowSizeInfo(global.fmd.appSetting['common.windowSizeId'])

  const { shouldUseDarkColors, theme } = global.fmd.theme
  const ses = session.fromPartition('persist:win-main')
  enableMediaCors(ses)
  const proxy = getProxy()
  setSesProxy(ses, proxy?.host, proxy?.port)

  /**
   * Initial window options
   */
  const options: Electron.BrowserWindowConstructorOptions = {
    height: windowSizeInfo.height,
    useContentSize: true,
    width: windowSizeInfo.width,
    frame: false,
    transparent: !global.envParams.cmdParams.dt,
    hasShadow: global.envParams.cmdParams.dt,
    // enableRemoteModule: false,
    // icon: join(global.__static, isWin ? 'icons/256x256.ico' : 'icons/512x512.png'),
    resizable: false,
    maximizable: false,
    fullscreenable: true,
    roundedCorners: global.envParams.cmdParams.dt,
    show: false,
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegrationInWorker: false,
      contextIsolation: true,
      webSecurity: true,
      nodeIntegration: false,
      sandbox: true,
      enableWebSQL: false,
      webgl: false,
      spellcheck: false, // 禁用拼写检查器
    },
  }
  if (global.envParams.cmdParams.dt) options.backgroundColor = theme.colors['--color-primary-light-1000']
  if (global.fmd.appSetting['common.startInFullscreen']) {
    options.fullscreen = true
  }
  browserWindow = new BrowserWindow(options)

  const rendererUrl = process.env.ELECTRON_RENDERER_URL?.replace(/\/$/, '')
  const winURL = process.env.NODE_ENV !== 'production' && rendererUrl
    ? `${rendererUrl}/renderer/index.html`
    : `file://${path.join(encodePath(__dirname), 'renderer/index.html')}`
  void browserWindow.loadURL(winURL + `?os=${getPlatform()}&osver=${encodeURIComponent(getOSVersion())}&dt=${global.envParams.cmdParams.dt}&dark=${shouldUseDarkColors}&theme=${encodeURIComponent(JSON.stringify(theme))}`)

  winEvent()

  if (global.envParams.cmdParams.odt) handleOpenDevTools(browserWindow.webContents)

  // global.fmd.mainWindowClosed = false
  // browserWindow.webContents.openDevTools()
  global.fmd.event_app.main_window_created(browserWindow)
}

export const isExistWindow = (): boolean => !!browserWindow
export const isShowWindow = (): boolean => {
  if (!browserWindow) return false
  return browserWindow.isVisible() && (isWin ? true : browserWindow.isFocused())
}

export const closeWindow = () => {
  if (!browserWindow) return
  browserWindow.close()
}

const setSesProxy = (ses: Electron.Session, host?: string, port?: string | number) => {
  if (host) {
    void ses.setProxy({
      mode: 'fixed_servers',
      proxyRules: `http://${host}:${port}`,
    })
  } else {
    void ses.setProxy({
      mode: 'direct',
    })
  }
}
export const setProxy = () => {
  if (!browserWindow) return
  const proxy = getProxy()
  setSesProxy(browserWindow.webContents.session, proxy?.host, proxy?.port)
}


export const sendEvent = <T = unknown>(name: string, params?: T) => {
  if (!browserWindow) return
  mainSend(browserWindow, name, params)
}

export const showSelectDialog = async(options: Electron.OpenDialogOptions) => {
  if (!browserWindow) throw new Error('main window is undefined')
  const result = await dialog.showOpenDialog(browserWindow, options)
  if (!result.canceled) authorizePaths(result.filePaths)
  return result
}
export const showDialog = ({ type, message, detail }: Electron.MessageBoxSyncOptions) => {
  if (!browserWindow) return
  dialog.showMessageBoxSync(browserWindow, {
    type,
    message,
    detail,
  })
}
export const showSaveDialog = async(options: Electron.SaveDialogOptions) => {
  if (!browserWindow) throw new Error('main window is undefined')
  const result = await dialog.showSaveDialog(browserWindow, options)
  if (!result.canceled) authorizePath(result.filePath)
  return result
}
export const minimize = () => {
  if (!browserWindow) return
  browserWindow.minimize()
}
export const maximize = () => {
  if (!browserWindow) return
  browserWindow.maximize()
}
export const unmaximize = () => {
  if (!browserWindow) return
  browserWindow.unmaximize()
}
export const toggleHide = () => {
  if (!browserWindow) return
  browserWindow.isVisible()
    ? browserWindow.hide()
    : browserWindow.show()
}
export const toggleMinimize = () => {
  if (!browserWindow) return
  if (browserWindow.isVisible()) {
    if (browserWindow.isMinimized()) browserWindow.restore()
    else browserWindow.minimize()
  } else browserWindow.show()
}
export const showWindow = () => {
  if (!browserWindow) return
  if (browserWindow.isVisible()) {
    if (browserWindow.isMinimized()) browserWindow.restore()
    else browserWindow.focus()
  } else browserWindow.show()
}
export const hideWindow = () => {
  if (!browserWindow) return
  browserWindow.hide()
}
export const setWindowBounds = (options: Partial<Electron.Rectangle>) => {
  if (!browserWindow) return
  browserWindow.setBounds(options)
}
export const setProgressBar = (progress: number, options?: Electron.ProgressBarOptions) => {
  if (!browserWindow) return
  browserWindow.setProgressBar(progress, options)
}
export const setIgnoreMouseEvents = (ignore: boolean, options?: Electron.IgnoreMouseEventsOptions) => {
  if (!browserWindow) return
  browserWindow.setIgnoreMouseEvents(ignore, options)
}
export const toggleDevTools = () => {
  if (!browserWindow) return
  if (browserWindow.webContents.isDevToolsOpened()) {
    browserWindow.webContents.closeDevTools()
  } else {
    handleOpenDevTools(browserWindow.webContents)
  }
}

export const setFullScreen = (isFullscreen: boolean): boolean => {
  if (!browserWindow) return false
  // in electron ^41.2.0, windows -dt mode need to set resizable to true before setting full screen
  if (global.envParams.cmdParams.dt) {
    if (isFullscreen) {
      browserWindow.setResizable(isFullscreen)
      browserWindow.setFullScreen(isFullscreen)
    } else {
      browserWindow.setFullScreen(isFullscreen)
      // windows need to set resizable to true after exiting full screen
      if (!isMac) browserWindow.setResizable(isFullscreen)
    }
  } else {
    browserWindow.setFullScreen(isFullscreen)
  }
  return isFullscreen
}

const taskBarButtonFlags: FMD.TaskBarButtonFlags = {
  empty: true,
  collect: false,
  play: false,
  next: true,
  prev: true,
}
export const setThumbarButtons = ({ empty, collect, play, next, prev }: FMD.TaskBarButtonFlags = taskBarButtonFlags) => {
  if (!isWin || !browserWindow) return
  taskBarButtonFlags.empty = empty
  taskBarButtonFlags.collect = collect
  taskBarButtonFlags.play = play
  taskBarButtonFlags.next = next
  taskBarButtonFlags.prev = prev
  browserWindow.setThumbarButtons(createTaskBarButtons(taskBarButtonFlags, action => {
    sendTaskbarButtonClick(action)
  }))
}

export const setThumbnailClip = (region: Electron.Rectangle) => {
  if (!browserWindow) return
  browserWindow.setThumbnailClip(region)
}


export const clearCache = async() => {
  if (!browserWindow) throw new Error('main window is undefined')
  await browserWindow.webContents.session.clearCache()
}

export const getCacheSize = async() => {
  if (!browserWindow) throw new Error('main window is undefined')
  return browserWindow.webContents.session.getCacheSize()
}

export const getWebContents = (): Electron.WebContents => {
  if (!browserWindow) throw new Error('main window is undefined')
  return browserWindow.webContents
}
