import { encodePath, isUrl, throttle } from '@common/utils'
import { isMac } from '@common/utils/node'
import migrateSetting from '@common/utils/migrateSetting'
import { redactSensitiveSettings, type JsonValue } from '@root/infrastructure/sqlite'
import { getSettingsStore } from './v3db'
import getStore from '@main/utils/store'
import { STORE_NAMES, URL_SCHEME_RXP } from '@common/constants'
import defaultSetting from '@main/defaultSetting'
import defaultHotKey from '@common/defaultHotKey'
import { nativeTheme, powerSaveBlocker } from 'electron'
import { joinPath } from '@common/utils/nodejs'
import themeJson from '@common/theme/index.json'

// json 推断类型与 FMD.Theme 各有出入（场景键可选性不同），统一按 FMD.Theme 使用。
const themes = themeJson as FMD.Theme[]

export const parseEnvParams = (argv = process.argv): { cmdParams: FMD.CmdParams, deeplink: string | null } => {
  const cmdParams: FMD.CmdParams = {}
  let deeplink = null
  const rx = /^-\w+/
  for (let param of argv) {
    if (URL_SCHEME_RXP.test(param)) {
      deeplink = param
    }

    if (!rx.test(param)) continue
    param = param.substring(1)
    let index = param.indexOf('=')
    if (index < 0) {
      cmdParams[param] = true
    } else {
      cmdParams[param.substring(0, index)] = param.substring(index + 1)
    }
  }
  return {
    cmdParams,
    deeplink,
  }
}

const primitiveType = ['string', 'boolean', 'number']
const checkPrimitiveType = (val: unknown): boolean => val === null || primitiveType.includes(typeof val)
// const handleMergeSetting = (defaultSetting: FMD.AppSetting, currentSetting: Partial<FMD.AppSetting>) => {
//   const updatedSettingKeys: Array<keyof FMD.AppSetting> = []
//   for (const key of Object.keys(defaultSetting) as Array<keyof FMD.AppSetting>) {
//     const currentValue: any = currentSetting[key]
//     const isPrimitive = checkPrimitiveType(currentValue)
//     // if (checkPrimitiveType(value)) {
//     if (!isPrimitive) continue
//     updatedSettingKeys.push(key)
//     // @ts-expect-error
//     defaultSetting[key] = currentValue
//     // } else {
//     //   if (!isPrimitive && currentValue != undefined) handleMergeSetting(value, currentValue)
//     // }
//   }
//   return {
//     setting: defaultSetting,
//     updatedSettingKeys,
//   }
// }

export const mergeSetting = (originSetting: FMD.AppSetting, targetSetting?: Partial<FMD.AppSetting> | null): {
  setting: FMD.AppSetting
  updatedSettingKeys: Array<keyof FMD.AppSetting>
  updatedSetting: Partial<FMD.AppSetting>
} => {
  let originSettingCopy: FMD.AppSetting = { ...originSetting }
  // const defaultVersion = targetSettingCopy.version
  const updatedSettingKeys: Array<keyof FMD.AppSetting> = []
  const updatedSetting: Partial<FMD.AppSetting> = {}

  if (targetSetting) {
    const originSettingKeys = Object.keys(originSettingCopy)
    const targetSettingKeys = Object.keys(targetSetting)

    if (originSettingKeys.length > targetSettingKeys.length) {
      for (const key of targetSettingKeys as Array<keyof FMD.AppSetting>) {
        const targetValue = targetSetting[key]
        const isPrimitive = checkPrimitiveType(targetValue)
        // if (checkPrimitiveType(value)) {
        if (!isPrimitive || targetValue == originSettingCopy[key] || originSettingCopy[key] === undefined) continue
        updatedSettingKeys.push(key)
        updatedSetting[key] = targetValue as never
        // @ts-expect-error
        originSettingCopy[key] = targetValue
        // } else {
        //   if (!isPrimitive && currentValue != undefined) handleMergeSetting(value, currentValue)
        // }
      }
    } else {
      for (const key of originSettingKeys as Array<keyof FMD.AppSetting>) {
        const targetValue = targetSetting[key]
        const isPrimitive = checkPrimitiveType(targetValue)
        // if (checkPrimitiveType(value)) {
        if (!isPrimitive || targetValue == originSettingCopy[key]) continue
        updatedSettingKeys.push(key)
        updatedSetting[key] = targetValue as never
        // @ts-expect-error
        originSettingCopy[key] = targetValue
        // } else {
        //   if (!isPrimitive && currentValue != undefined) handleMergeSetting(value, currentValue)
        // }
      }
    }
  }

  return {
    setting: originSettingCopy,
    updatedSettingKeys,
    updatedSetting,
  }
}

const applyInitSetting = (setting: FMD.AppSetting) => {
  if (global.envParams.cmdParams.hidden && !setting['tray.enable']) {
    setting['tray.enable'] = true
  }
}

export const updateSetting = (setting?: Partial<FMD.AppSetting>, isInit: boolean = false) => {
  let originSetting: FMD.AppSetting
  if (isInit) {
    setting &&= migrateSetting(setting)
    applyInitSetting(setting as FMD.AppSetting)
    originSetting = { ...defaultSetting }
  } else originSetting = global.fmd.appSetting

  const result = mergeSetting(originSetting, setting)

  result.setting.version = defaultSetting.version

  if (!isInit) {
    const store = getSettingsStore()
    if (store) {
      store.set(result.updatedSetting as unknown as Record<string, JsonValue>)
    } else {
      // v3 不可用时保持旧 JSON 写入，作为回滚与降级路径。
      const jsonSetting = redactSensitiveSettings(result.setting as unknown as Record<string, JsonValue>)
      getStore(STORE_NAMES.APP_SETTINGS).override({ version: result.setting.version, setting: jsonSetting })
    }
  }
  return result
}

/**
 * 初始化设置：SQLite 优先，JSON Store 作为旧数据来源与降级路径。
 */
export const initSetting = async(): Promise<{ setting: FMD.AppSetting }> => {
  const electronStore_config = getStore(STORE_NAMES.APP_SETTINGS)
  const legacy = electronStore_config.get('setting') as Partial<FMD.AppSetting> | undefined
  let source: Partial<FMD.AppSetting> = legacy ? migrateSetting(legacy) : {}

  const store = getSettingsStore()
  if (store) {
    const sqlite = await store.loadAll()
    source = { ...source, ...(sqlite as Partial<FMD.AppSetting>) }
  }

  const result = mergeSetting({ ...defaultSetting }, source)
  applyInitSetting(result.setting)
  result.setting.version = defaultSetting.version
  return result
}

/**
 * 初始化快捷键设置
 */
export const initHotKey = () => {
  const electronStore_hotKey = getStore(STORE_NAMES.HOTKEY)

  let localConfig = electronStore_hotKey.get('local') as FMD.HotKeyConfig | null
  let globalConfig = electronStore_hotKey.get('global') as FMD.HotKeyConfig | null

  if (globalConfig) {
    // 移除v2.2.0及之前设置的全局媒体快捷键注册
    if (globalConfig.keys.MediaPlayPause) {
      delete globalConfig.keys.MediaPlayPause
      delete globalConfig.keys.MediaNextTrack
      delete globalConfig.keys.MediaPreviousTrack
      electronStore_hotKey.set('global', globalConfig)
    }
  } else {
    localConfig = JSON.parse(JSON.stringify(defaultHotKey.local))
    globalConfig = JSON.parse(JSON.stringify(defaultHotKey.global))
    electronStore_hotKey.set('local', localConfig)
    electronStore_hotKey.set('global', globalConfig)
  }

  return {
    local: localConfig!,
    global: globalConfig!,
  }
}

type HotKeyType = 'local' | 'global'

const saveHotKeyConfig = throttle<[FMD.HotKeyConfigAll]>((config: FMD.HotKeyConfigAll) => {
  for (const key of Object.keys(config) as HotKeyType[]) {
    global.fmd.hotKey.config[key] = config[key]
    getStore(STORE_NAMES.HOTKEY).set(key, config[key])
  }
})
export const saveAppHotKeyConfig = (config: FMD.HotKeyConfigAll) => {
  saveHotKeyConfig(config)
}

export const openDevTools = (webContents: Electron.WebContents) => {
  webContents.openDevTools({
    mode: 'undocked',
  })
}


let userThemes: FMD.Theme[]
export const getAllThemes = () => {
  userThemes ??= getStore(STORE_NAMES.THEME).get('themes') as (FMD.Theme[] | null) ?? []
  return {
    themes,
    userThemes,
    dataPath: joinPath(global.fmdDataPath, 'theme_images'),
  }
}

export const saveTheme = (theme: FMD.Theme) => {
  const targetTheme = userThemes.find(t => t.id === theme.id)
  if (targetTheme) Object.assign(targetTheme, theme)
  else userThemes.push(theme)
  getStore(STORE_NAMES.THEME).set('themes', userThemes)
}

export const removeTheme = (id: string) => {
  const index = userThemes.findIndex(t => t.id === id)
  if (index < 0) return
  userThemes.splice(index, 1)
  getStore(STORE_NAMES.THEME).set('themes', userThemes)
}

const copyTheme = (theme: FMD.Theme): FMD.Theme => {
  return {
    ...theme,
    config: {
      ...theme.config,
      extInfo: { ...theme.config.extInfo },
      themeColors: { ...theme.config.themeColors },
    },
  }
}
export const getTheme = () => {
  // fs.promises.readdir()
  const shouldUseDarkColors = nativeTheme.shouldUseDarkColors
  let themeId = global.fmd.appSetting['theme.id'] == 'auto'
    ? shouldUseDarkColors
      ? global.fmd.appSetting['theme.darkId']
      : global.fmd.appSetting['theme.lightId']
    : global.fmd.appSetting['theme.id']
  // themeId = 'naruto'
  // themeId = 'pink'
  // themeId = 'black'
  let theme = themes.find(theme => theme.id == themeId)
  if (!theme) {
    userThemes = getStore(STORE_NAMES.THEME).get('themes') as FMD.Theme[] | null ?? []
    theme = userThemes.find(theme => theme.id == themeId)
    if (theme) {
      if (theme.config.extInfo['--background-image'] != 'none') {
        theme = copyTheme(theme)
        theme.config.extInfo['--background-image'] =
          isUrl(theme.config.extInfo['--background-image'])
            ? `url(${theme.config.extInfo['--background-image']})`
            : `url(${encodePath(joinPath(global.fmdDataPath, 'theme_images', theme.config.extInfo['--background-image']))})`
      }
    } else {
      themeId = global.fmd.appSetting['theme.id'] == 'auto' && shouldUseDarkColors ? 'black' : 'green'
      theme = themes.find(theme => theme.id == themeId) as FMD.Theme
    }
  }

  const colors: Record<string, string> = {
    ...theme.config.themeColors,
    ...theme.config.extInfo,
  }

  return {
    shouldUseDarkColors,
    theme: {
      id: global.fmd.appSetting['theme.id'],
      name: theme.name,
      isDark: theme.isDark,
      isDarkFont: theme.isDarkFont,
      colors,
    },
  }
}

let powerSaveBlockerId: number | null = null
export const setPowerSaveBlocker = (enabled: boolean) => {
  let isEnabled = powerSaveBlockerId != null && powerSaveBlocker.isStarted(powerSaveBlockerId)
  if (enabled) {
    if (isEnabled) return
    powerSaveBlockerId = powerSaveBlocker.start(isMac ? 'prevent-display-sleep' : 'prevent-app-suspension')
  } else {
    if (!isEnabled) return
    powerSaveBlocker.stop(powerSaveBlockerId!)
    powerSaveBlockerId = null
  }
}


let envProxy: null | { host: string, port: number } = null
export const getProxy = () => {
  if (global.fmd.appSetting['network.proxy.enable'] && global.fmd.appSetting['network.proxy.host']) {
    return {
      host: global.fmd.appSetting['network.proxy.host'],
      port: parseInt(global.fmd.appSetting['network.proxy.port'] || '80'),
    }
  }
  if (envProxy) {
    return {
      host: envProxy.host,
      port: envProxy.port,
    }
  } else {
    const envProxyStr = envParams.cmdParams['proxy-server']
    if (envProxyStr && typeof envProxyStr == 'string') {
      const [host = '', port = ''] = envProxyStr.split(':')
      return envProxy = {
        host,
        port: parseInt(port || '80'),
      }
    }
  }

  return null
}
