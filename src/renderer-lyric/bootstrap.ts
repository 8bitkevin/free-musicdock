const formatLang = (lang = 'en'): string => {
  if (lang === 'zh-cn') return 'zh-Hans'
  if (lang === 'zh-tw') return 'zh-Hant'
  return lang.split('-')[0] ?? 'en'
}

window.setLang = (lang = navigator.language.toLocaleLowerCase()) => {
  document.documentElement.setAttribute('lang', formatLang(lang))
}
window.setLang()

const params = new URLSearchParams(window.location.search)
window.os = params.get('os') === 'windows' ? 'windows' : 'mac'
document.documentElement.classList.add(window.os)
document.documentElement.dataset.theme = params.get('dark') === 'true' ? 'dark' : 'light'
window.dom_style_theme = document.createElement('style')
window.dom_style_lyric = document.createElement('style')

window.setTheme = colors => {
  window.dom_style_theme.innerText = `:root {${Object.entries(colors).map(([key, value]) => `${key}:${value};`).join('')}}`
}
window.setLyricColor = colors => {
  window.dom_style_lyric.innerText = `:root {${Object.entries(colors).map(([key, value]) => `${key}:${value};`).join('')}}`
}
document.body.appendChild(window.dom_style_lyric)

const themeParam = params.get('theme')
if (themeParam) {
  try {
    const theme: unknown = JSON.parse(themeParam)
    if (typeof theme === 'object' && theme !== null && 'colors' in theme) {
      const colors = (theme as { colors?: unknown }).colors
      if (typeof colors === 'object' && colors !== null) {
        const isDark = 'isDark' in theme && (theme as { isDark?: unknown }).isDark === true
        document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
        window.setTheme(Object.fromEntries(
          Object.entries(colors).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
        ))
        document.body.appendChild(window.dom_style_theme)
      }
    }
  } catch {
    // 初始主题异常时保留默认主题，后续主题事件仍可正常更新。
  }
}

export {}
