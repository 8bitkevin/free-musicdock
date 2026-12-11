import { app } from 'electron'
import './utils/logInit'
import './error'
import {
  initGlobalData,
  initSingleInstanceHandle,
  applyElectronEnvParams,
  setUserDataPath,
  registerDeeplink,
  listenerAppEvent,
} from './app'
import { initAppSetting } from '@main/app'
import registerModules from '@main/modules'

// 初始化应用
const init = () => {
  void initAppSetting().then(() => {
    registerModules()
    global.fmd.event_app.app_inited()
  })
}

// 单实例判定必须最先执行：拿到锁之前不能创建 worker 或窗口
const hasSingleInstanceLock = initSingleInstanceHandle()

if (!hasSingleInstanceLock) {
  // 已有实例在运行：不初始化任何模块、不创建 worker，直接退出
  app.quit()
} else {
  initGlobalData()
  applyElectronEnvParams()
  setUserDataPath()
  registerDeeplink(init)
  listenerAppEvent(init)

  // https://github.com/electron/electron/issues/16809
  void app.whenReady().then(() => {
    init()
  })
}
