// import { getListFromState } from './list'
// import { downloadList } from './download'


// export const getList = (listId: string | null): FMD.Download.ListItem[] | FMD.Music.MusicInfo[] => {
//   return listId == 'download' ? downloadList : getListFromState(listId)
// }
import { encodePath, isUrl } from '@common/utils/common'
import { joinPath } from '@shared/path'
import { markRaw, shallowReactive } from '@common/utils/vueTools'
import { getThemes as getTheme } from '@renderer/utils/ipc'
import { applyScene, resolveScene } from '@renderer/core/ui/scene'
import { qualityList, themeInfo, themeShouldUseDarkColors } from './index'

export const assertApiSupport = (source: FMD.Source): boolean => {
  return source == 'local' || qualityList.value[source] != null
}

export const buildBgUrl = (originUrl: string, dataPath: string): string => {
  return isUrl(originUrl)
    ? `url(${originUrl})`
    : `url(${encodePath(joinPath(dataPath, originUrl).replaceAll('\\', '/'))})`
}

export const getThemes = (callback: (themeInfo: FMD.ThemeInfo) => void) => {
  if (themeInfo.themes.length) {
    callback(themeInfo)
    return
  }
  void getTheme().then(info => {
    themeInfo.themes = markRaw(info.themes)
    themeInfo.userThemes = shallowReactive(info.userThemes)
    themeInfo.dataPath = info.dataPath
    callback(themeInfo)
  })
}
export const buildThemeColors = (theme: FMD.Theme, dataPath: string) => {
  if (theme.isCustom && theme.config.extInfo['--background-image'] != 'none') {
    theme = copyTheme(theme)
    theme.config.extInfo['--background-image'] = buildBgUrl(theme.config.extInfo['--background-image'], dataPath)
  }
  const colors: Record<string, string> = {
    ...theme.config.themeColors,
    ...theme.config.extInfo,
  }

  return colors
}

export const copyTheme = (theme: FMD.Theme): FMD.Theme => {
  return {
    ...theme,
    config: {
      ...theme.config,
      extInfo: { ...theme.config.extInfo },
      themeColors: { ...theme.config.themeColors },
    },
  }
}

export const findTheme = (themeInfo: FMD.ThemeInfo, id: string): FMD.Theme | undefined => {
  let theme = themeInfo.themes.find(theme => theme.id == id)
  if (theme) return theme
  theme = themeInfo.userThemes.find(theme => theme.id == id)
  return theme
}

/** 'auto' 按系统深浅色取对应主题；主题不存在（例如已被移除的旧主题）时回退到内置默认 */
export const resolveTheme = (themeInfo: FMD.ThemeInfo, id: string, lightId: string, darkId: string): FMD.Theme | undefined => {
  const useDark = themeShouldUseDarkColors.value
  let themeId = id == 'auto' ? (useDark ? darkId : lightId) : id
  let theme = findTheme(themeInfo, themeId)
  if (!theme) {
    themeId = id == 'auto' && useDark ? 'black' : 'green'
    theme = themeInfo.themes.find(theme => theme.id == themeId) ?? themeInfo.themes[0]
  }
  return theme
}

export const applyTheme = (id: string, lightId: string, darkId: string, dataPath: string) => {
  getThemes((themeInfo) => {
    const theme = resolveTheme(themeInfo, id, lightId, darkId)
    if (!theme) return
    document.documentElement.dataset.theme = theme.isDark ? 'dark' : 'light'
    window.setTheme(buildThemeColors(theme, dataPath))
    // 主题 = 场景：切换主题时整窗的氛围一起换
    applyScene(resolveScene(theme))
  })
}
