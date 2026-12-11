import keyBind from '../utils/keyBind'
import { HOTKEY_COMMON } from '@common/hotKey'
import Event from './Event'
import { appSetting } from '@renderer/store/setting'

declare class keyEventTypes extends Event {}

export type KeyEventTypes = keyEventTypes

export const createKeyEventHub = (): keyEventTypes => {
  return new Event()
}

window.fmdRuntime.isEditingHotKey = false
// let appHotKeyConfig: FMD.HotKeyConfigAll = window.fmdRuntime.appHotKeyConfig

export const registerKeyEvent = () => {
  keyBind.bindKey((key, eventKey, type, event, keys, isEditing) => {
    // console.log(`key_${key}_${type}`)
    window.app_event.keyDown({ event, keys, key, eventKey, type })
    // console.log(event, key)
    // console.log(key, eventKey, type, event, keys)
    if (window.fmdRuntime.isEditingHotKey || (isEditing && type == 'down') || event?.fmd_handled) return
    if (event && window.fmdRuntime.appHotKeyConfig.local.enable && window.fmdRuntime.appHotKeyConfig.local.keys[key] && (key != 'escape' || !((event.target as HTMLElement).classList.contains('ignore-esc')))) {
      // console.log(key, eventKey, type, keys, isEditing)
      event.preventDefault()
      if (type == 'up') return

      // 软件内快捷键的最小化触发时
      // 如果已启用托盘，则隐藏程序，否则最小化程序
      if (window.fmdRuntime.appHotKeyConfig.local.keys[key].action == HOTKEY_COMMON.min.action && appSetting['tray.enable']) {
        window.key_event.emit(HOTKEY_COMMON.hide_toggle.action)
        return
      }

      window.key_event.emit(window.fmdRuntime.appHotKeyConfig.local.keys[key].action)
      return
    }
    // console.log(`key_${key}_${type}`)
    window.key_event.emit(`key_${key}_${type}`, { event, keys, key, eventKey, type })
    if (key != eventKey) window.key_event.emit(`key_${eventKey}_${type}`, { event, keys, key, eventKey, type })
  })
}

export const unregisterKeyEvent = () => {
  keyBind.unbindKey()
}

export const clearDownKeys = () => {
  keyBind.clearDownKeys()
}
