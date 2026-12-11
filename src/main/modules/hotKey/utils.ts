import { globalShortcut } from 'electron'
import { log } from '@common/utils/node'

export const handleKeyDown = (key: string) => {
  if (!global.fmd.hotKey.enable) return
  global.fmd.event_app.hot_key_down({ type: 'global', key })
}

const transformedKeyRxp = /(^|\+)[a-z]/g

export const transformedKey = (key: string): string => {
  if (key.includes('arrow')) key = key.replace(/arrow/g, '')
  return key.replace('mod', 'CommandOrControl').replace(transformedKeyRxp, l => l.toUpperCase())
}

export const registerHotkey = ({ key, info }: FMD.RegisterKeyInfo): boolean => {
  let targetKey = global.fmd.hotKey.state.get(key)
  if (targetKey?.status) return true
  const transKey = transformedKey(key)
  // console.log('Register key:', transKey)
  if (targetKey) {
    targetKey.info = info
  } else {
    targetKey = {
      status: false,
      info,
    }
    global.fmd.hotKey.state.set(key, targetKey)
  }
  const status = targetKey.status = globalShortcut.isRegistered(transKey)
    ? false
    : globalShortcut.register(transKey, () => {
      handleKeyDown(key)
    })
  return status
}

export const unRegisterHotkey = (key: string) => {
  let transKey = transformedKey(key)
  // console.log('Unregister key:', transKey)
  globalShortcut.unregister(transKey)
  global.fmd.hotKey.state.delete(key)
}

export const unRegisterHotkeyAll = () => {
  global.fmd.hotKey.state.clear()
  globalShortcut.unregisterAll()
}


const handleRegisterHotkey = (data: FMD.RegisterKeyInfo) => {
  let ret = registerHotkey(data)
  if (!ret) log.info('Register hot key failed:', data.key)
}


export const init = (isForce = false) => {
  unRegisterHotkeyAll()
  if (!isForce && !global.fmd.hotKey.config.global.enable) return
  // global.fmd.hotKey.state = {}
  // console.log(global.fmd.hotKey.config.global.keys)
  for (const [key, info] of Object.entries(global.fmd.hotKey.config.global.keys)) {
    try {
      handleRegisterHotkey({ key, info })
    } catch (err) {
      log.info(err)
    }
  }
}
