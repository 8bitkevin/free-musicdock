// 渲染进程启动引导：在应用主模块加载前设置语言、平台类名与主题数据。
// 独立为模块脚本，避免内联脚本，便于启用严格 CSP。

const formatLang = (lang = 'en'): string => {
  if (lang === 'zh-cn') return 'zh-Hans'
  if (lang === 'zh-tw') return 'zh-Hant'
  return lang.split('-')[0] ?? 'en'
}

window.setLang = (lang = navigator.language.toLocaleLowerCase()) => {
  document.documentElement.setAttribute('lang', formatLang(lang))
}

window.setLang()

const os = /os=(\w+)/.exec(window.location.search)?.[1]
const osver = decodeURIComponent(/osver=([^&]+)/.exec(window.location.search)?.[1] ?? '')
if (os) document.documentElement.classList.add(os, `${os}-${osver}`)
window.shouldUseDarkColors = /dark=true/.test(window.location.search)
window.dt = /dt=true/.test(window.location.search)
document.documentElement.classList.add(window.dt ? 'disableTransparent' : 'transparent')
document.documentElement.dataset.theme = window.shouldUseDarkColors ? 'dark' : 'light'

window.dom_style = document.createElement('style')

window.setTheme = colors => {
  window.dom_style.innerText = `:root {${(Object.entries(colors)).map(([key, value]) => `${key}:${value};`).join('')}}`
}

const applyThemeColor = (theme: string) => {
  const parsed = JSON.parse(decodeURIComponent(theme)) as { colors: Record<string, string>, isDark?: boolean }
  window.setTheme(parsed.colors)
  if (typeof parsed.isDark == 'boolean') {
    document.documentElement.dataset.theme = parsed.isDark ? 'dark' : 'light'
  }
  document.body.appendChild(window.dom_style)
}

const themeMatch = /theme=(.+?)(?:#|$)/.exec(window.location.search)
if (themeMatch?.[1]) applyThemeColor(themeMatch[1])
