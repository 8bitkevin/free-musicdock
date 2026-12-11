import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { mainHandle } from '@common/mainIpc'
import { sendEvent } from '../main'
// import getStore from '@common/store'


// const { registerHotkey, unRegisterHotkey } = require('../modules/hotKey/utils')

// mainHandle(ipcMainWindowNames.set_hot_key_config, async(event, { action, data }) => {
//   switch (action) {
//     case 'config':
//       global.fmd_event.hotKey.saveConfig(data.data, MAIN_WINDOW_EVENT_NAME.source)
//       return
//     case 'register':
//       return registerHotkey(data)
//     case 'unregister':
//       return unRegisterHotkey(data)
//   }
// })

export default () => {
  mainHandle<FMD.HotKeyConfigAll>(WIN_MAIN_RENDERER_EVENT_NAME.get_hot_key, async() => {
    // const electronStore_hotKey = getStore('hotKey')
    return {
      local: global.fmd.hotKey?.config.local,
      global: global.fmd.hotKey?.config.global,
    }
  })

  // global.fmd.event_app.on(APP_EVENT_NAMES.hotKeyConfig, (config, source) => {
  //   if (!global.modules.mainWindow || source === MAIN_WINDOW_EVENT_NAME.name) return
  //   mainSend(global.modules.mainWindow, WIN_MAIN_RENDERER_EVENT_NAME.set_hot_key_config, { config, source })
  // })
}

export const handleKeyDown = (type: string, key: string) => {
  sendEvent<FMD.HotKeyEvent>(WIN_MAIN_RENDERER_EVENT_NAME.key_down, { type, key })
}

export const hotKeyConfigUpdate = (config: FMD.HotKeyConfigAll) => {
  sendEvent<FMD.HotKeyConfigAll>(WIN_MAIN_RENDERER_EVENT_NAME.set_hot_key_config, config)
}
