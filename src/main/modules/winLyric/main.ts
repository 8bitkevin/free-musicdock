import path from 'node:path'
import { BrowserWindow } from 'electron'
import { debounce } from '@common/utils'
import { getPlatform, isWin } from '@common/utils/node'
import { initWindowSize, minHeight, minWidth } from './utils'
import { mainSend } from '@common/mainIpc'
import { encodePath } from '@common/utils/electron'

// require('./event')
// require('./rendererEvent')

let browserWindow: Electron.BrowserWindow | null = null
let isWinBoundsUpdateing = false

const saveBoundsConfig = debounce((config: Partial<FMD.AppSetting>) => {
  global.fmd.event_app.update_config(config)
  if (isWinBoundsUpdateing) isWinBoundsUpdateing = false
}, 500)

const getWindowBoundsConfig = (bounds: Electron.Rectangle): Partial<FMD.AppSetting> => {
  const config: Partial<FMD.AppSetting> = {
    'desktopLyric.width': bounds.width,
    'desktopLyric.height': bounds.height,
    'desktopLyric.x': bounds.x,
    'desktopLyric.y': bounds.y,
  }
  return config
}

const winEvent = () => {
  if (!browserWindow) return

  // browserWindow.on('close', () => {
  //   if (global.fmd.appSetting['desktopLyric.enable'] && !global.fmd.mainWindowClosed) {
  //     browserWindow = null
  //     global.fmd.event_app.update_config({ 'desktopLyric.enable': false })
  //   }
  // })

  browserWindow.on('closed', () => {
    browserWindow = null
  })

  browserWindow.on('move', () => {
    // bounds = browserWindow.getBounds()
    // console.log('move', isWinBoundsUpdateing)
    if (isWinBoundsUpdateing) {
      saveBoundsConfig(getWindowBoundsConfig(browserWindow!.getBounds()))
    } else if (isWin) { // MacOS 未知，故只在 Windows 下执行强制设置
      // 非主动调整窗口触发的窗口位置变化将重置回设置值
      browserWindow!.setBounds({
        x: global.fmd.appSetting['desktopLyric.x'] ?? 0,
        y: global.fmd.appSetting['desktopLyric.y'] ?? 0,
        width: global.fmd.appSetting['desktopLyric.width'],
        height: global.fmd.appSetting['desktopLyric.height'],
      })
    }
  })

  browserWindow.on('resize', () => {
    // bounds = browserWindow.getBounds()
    // console.log(bounds)
    isWinBoundsUpdateing = true
    saveBoundsConfig(getWindowBoundsConfig(browserWindow!.getBounds()))
  })

  // browserWindow.on('restore', () => {
  //   browserWindow.webContents.send('restore')
  // })
  // browserWindow.on('focus', () => {
  //   browserWindow.webContents.send('focus')
  // })

  // https://github.com/electron/electron/issues/48859
  let isWindowShown = false
  const win = browserWindow
  const showWindowHandle = () => {
    if (isWindowShown || browserWindow !== win) return
    isWindowShown = true
    showWindow()
    if (global.fmd.appSetting['desktopLyric.isLock']) {
      browserWindow.setIgnoreMouseEvents(true, { forward: global.fmd.appSetting['desktopLyric.isHoverHide'] })
    }
    if (global.fmd.appSetting['desktopLyric.isAlwaysOnTop'] && global.fmd.appSetting['desktopLyric.isAlwaysOnTopLoop']) alwaysOnTopTools.startLoop()
    browserWindow.blur()
  }
  browserWindow.once('ready-to-show', showWindowHandle)
}

export const createWindow = () => {
  closeWindow()
  if (!global.envParams.workAreaSize) return
  let x = global.fmd.appSetting['desktopLyric.x']
  let y = global.fmd.appSetting['desktopLyric.y']
  let width = global.fmd.appSetting['desktopLyric.width']
  let height = global.fmd.appSetting['desktopLyric.height']
  let isAlwaysOnTop = global.fmd.appSetting['desktopLyric.isAlwaysOnTop']
  // let isLockScreen = global.fmd.appSetting['desktopLyric.isLockScreen']
  let isShowTaskbar = global.fmd.appSetting['desktopLyric.isShowTaskbar']
  // let { width: screenWidth, height: screenHeight } = global.envParams.workAreaSize
  const winSize = initWindowSize(x, y, width, height)
  global.fmd.event_app.update_config({
    'desktopLyric.x': winSize.x,
    'desktopLyric.y': winSize.y,
    'desktopLyric.width': winSize.width,
    'desktopLyric.height': winSize.height,
  })

  const { shouldUseDarkColors, theme } = global.fmd.theme

  /**
   * Initial window options
   */
  browserWindow = new BrowserWindow({
    height: winSize.height,
    width: winSize.width,
    x: winSize.x,
    y: winSize.y,
    minWidth,
    minHeight,
    useContentSize: true,
    frame: false,
    transparent: true,
    hasShadow: false,
    // enableRemoteModule: false,
    // icon: join(global.__static, isWin ? 'icons/256x256.ico' : 'icons/512x512.png'),
    resizable: isWin,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    roundedCorners: false,
    show: false,
    alwaysOnTop: isAlwaysOnTop,
    skipTaskbar: !isShowTaskbar,
    webPreferences: {
      preload: path.join(__dirname, 'lyric-preload.js'),
      contextIsolation: true,
      webSecurity: true,
      sandbox: true,
      nodeIntegration: false,
      enableWebSQL: false,
      webgl: false,
      spellcheck: false, // 禁用拼写检查器
      backgroundThrottling: false,
    },
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL?.replace(/\/$/, '')
  const winURL = process.env.NODE_ENV !== 'production' && rendererUrl
    ? `${rendererUrl}/renderer-lyric/index.html`
    : `file://${path.join(encodePath(__dirname), 'renderer-lyric/index.html')}`
  void browserWindow.loadURL(winURL + `?os=${getPlatform()}&dark=${shouldUseDarkColors}&theme=${encodeURIComponent(JSON.stringify(theme))}`)

  winEvent()
  // browserWindow.webContents.openDevTools()
  global.fmd.event_app.desktop_lyric_window_created(browserWindow)
}
export const isExistWindow = (): boolean => !!browserWindow

export const closeWindow = () => {
  if (!browserWindow) return
  browserWindow.close()
}

export const showWindow = () => {
  if (!browserWindow) return
  browserWindow.show()
}

export const setResizeable = (isResizeable: boolean) => {
  if (!browserWindow) return
  browserWindow.setResizable(isResizeable)
}

export const sendEvent = <T = unknown>(name: string, params?: T) => {
  if (!browserWindow) return
  mainSend(browserWindow, name, params)
}

export const getBounds = (): Electron.Rectangle | null => {
  if (!browserWindow) return null
  return browserWindow.getBounds()
}

export const setBounds = (bounds: Electron.Rectangle) => {
  if (!browserWindow) return
  isWinBoundsUpdateing = true
  browserWindow.setBounds(bounds)
}


export const setIgnoreMouseEvents = (ignore: boolean, options?: Electron.IgnoreMouseEventsOptions) => {
  if (!browserWindow) return
  browserWindow.setIgnoreMouseEvents(ignore, options)
}

export const setSkipTaskbar = (skip: boolean) => {
  if (!browserWindow) return
  browserWindow.setSkipTaskbar(skip)
}

export const setAlwaysOnTop = (flag: boolean, level?: 'normal' | 'floating' | 'torn-off-menu' | 'modal-panel' | 'main-menu' | 'status' | 'pop-up-menu' | 'screen-saver' | undefined, relativeLevel?: number | undefined) => {
  if (!browserWindow) return
  browserWindow.setAlwaysOnTop(flag, level, relativeLevel)
}

export const getMainFrame = (): Electron.WebFrameMain | null => {
  if (!browserWindow) return null
  return browserWindow.webContents.mainFrame
}

interface AlwaysOnTopTools {
  timeout: NodeJS.Timeout | null
  setAlwaysOnTop: (isLoop: boolean) => void
  startLoop: () => void
  clearLoop: () => void
}
export const alwaysOnTopTools: AlwaysOnTopTools = {
  timeout: null,
  setAlwaysOnTop(isLoop) {
    this.clearLoop()
    setAlwaysOnTop(global.fmd.appSetting['desktopLyric.isAlwaysOnTop'], 'screen-saver')
    // console.log(isLoop)
    if (isLoop) this.startLoop()
  },
  startLoop() {
    this.clearLoop()
    this.timeout = setInterval(() => {
      if (!isExistWindow()) {
        this.clearLoop()
        return
      }
      setAlwaysOnTop(true, 'screen-saver')
    }, 500)
  },
  clearLoop() {
    if (!this.timeout) return
    clearInterval(this.timeout)
    this.timeout = null
  },
}
