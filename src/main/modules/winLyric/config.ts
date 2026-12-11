import { closeWindow, createWindow, getBounds, isExistWindow, alwaysOnTopTools, setBounds, setIgnoreMouseEvents, setSkipTaskbar } from './main'
import { sendConfigChange, sendMouseLeave } from './rendererEvent'
import { buildLyricConfig, getLyricWindowBounds, initWindowSize, watchConfigKeys } from './utils'
import { mouseCheckTools } from './mouseCheckTools'

let isLock: boolean
let isEnable: boolean
let isAlwaysOnTop: boolean
let isAlwaysOnTopLoop: boolean
let isShowTaskbar: boolean
let isLockScreen: boolean
let isHoverHide: boolean


export const setLrcConfig = (keys: Array<keyof FMD.AppSetting>, setting: Partial<FMD.AppSetting>) => {
  if (!watchConfigKeys.some(key => keys.includes(key))) return

  if (isExistWindow()) {
    sendConfigChange(buildLyricConfig(setting))
    if (keys.includes('desktopLyric.isLock') && isLock != global.fmd.appSetting['desktopLyric.isLock']) {
      isLock = global.fmd.appSetting['desktopLyric.isLock']
      if (global.fmd.appSetting['desktopLyric.isLock']) {
        setIgnoreMouseEvents(true, { forward: global.fmd.appSetting['desktopLyric.isHoverHide'] })
        mouseCheckTools.runCheck(sendMouseLeave)
      } else {
        setIgnoreMouseEvents(false, { forward: global.fmd.appSetting['desktopLyric.isHoverHide'] })
        mouseCheckTools.cacnelCheck()
      }
    }
    if (keys.includes('desktopLyric.isHoverHide') && isHoverHide != global.fmd.appSetting['desktopLyric.isHoverHide']) {
      isHoverHide = global.fmd.appSetting['desktopLyric.isHoverHide']
      setIgnoreMouseEvents(global.fmd.appSetting['desktopLyric.isLock'], { forward: isHoverHide })
      if (isHoverHide) {
        mouseCheckTools.runCheck(sendMouseLeave)
      } else {
        mouseCheckTools.cacnelCheck()
      }
    }
    if (keys.includes('desktopLyric.isAlwaysOnTop') && isAlwaysOnTop != global.fmd.appSetting['desktopLyric.isAlwaysOnTop']) {
      isAlwaysOnTop = global.fmd.appSetting['desktopLyric.isAlwaysOnTop']
      alwaysOnTopTools.setAlwaysOnTop(global.fmd.appSetting['desktopLyric.isAlwaysOnTopLoop'])
      if (isAlwaysOnTop && global.fmd.appSetting['desktopLyric.isAlwaysOnTopLoop']) {
        alwaysOnTopTools.startLoop()
      } else alwaysOnTopTools.clearLoop()
    }
    if (keys.includes('desktopLyric.isShowTaskbar') && isShowTaskbar != global.fmd.appSetting['desktopLyric.isShowTaskbar']) {
      isShowTaskbar = global.fmd.appSetting['desktopLyric.isShowTaskbar']
      setSkipTaskbar(!global.fmd.appSetting['desktopLyric.isShowTaskbar'])
    }
    if (keys.includes('desktopLyric.isAlwaysOnTopLoop') && isAlwaysOnTopLoop != global.fmd.appSetting['desktopLyric.isAlwaysOnTopLoop']) {
      isAlwaysOnTopLoop = global.fmd.appSetting['desktopLyric.isAlwaysOnTopLoop']
      if (!global.fmd.appSetting['desktopLyric.isAlwaysOnTop']) return
      if (isAlwaysOnTopLoop) {
        alwaysOnTopTools.startLoop()
      } else {
        alwaysOnTopTools.clearLoop()
      }
    }
    if (keys.includes('desktopLyric.isLockScreen') && isLockScreen != global.fmd.appSetting['desktopLyric.isLockScreen']) {
      isLockScreen = global.fmd.appSetting['desktopLyric.isLockScreen']
      if (global.fmd.appSetting['desktopLyric.isLockScreen']) {
        setBounds(getLyricWindowBounds(getBounds()!, {
          x: 0,
          y: 0,
          w: global.fmd.appSetting['desktopLyric.width'],
          h: global.fmd.appSetting['desktopLyric.height'],
        }))
      }
    }
    if (keys.includes('desktopLyric.x') && setting['desktopLyric.x'] == null) {
      setBounds(initWindowSize(
        global.fmd.appSetting['desktopLyric.x'],
        global.fmd.appSetting['desktopLyric.y'],
        global.fmd.appSetting['desktopLyric.width'],
        global.fmd.appSetting['desktopLyric.height'],
      ))
    }
  }
  if (keys.includes('desktopLyric.enable') && isEnable != global.fmd.appSetting['desktopLyric.enable']) {
    isEnable = global.fmd.appSetting['desktopLyric.enable']
    if (global.fmd.appSetting['desktopLyric.enable']) {
      createWindow()
    } else {
      alwaysOnTopTools.clearLoop()
      mouseCheckTools.cacnelCheck()
      closeWindow()
    }
  }
}
