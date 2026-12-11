// 导航白名单：只允许应用自身页面，外部 http(s) 链接交由系统浏览器打开。

export interface NavigationOptions {
  devUrl?: string
  whitelist?: RegExp[]
}

const isHttpUrl = (url: string): boolean => /^https?:\/\//i.test(url)

export const isAllowedAppNavigation = (url: string, options: NavigationOptions = {}): boolean => {
  if (!url) return false
  if (options.whitelist?.some(pattern => pattern.test(url))) return true

  const devUrl = options.devUrl?.replace(/\/+$/, '')
  if (devUrl && (url === devUrl || url.startsWith(`${devUrl}/`))) return true

  if (!url.startsWith('file://')) return false
  try {
    const pathname = new URL(url).pathname
    return pathname.includes('/dist/renderer/') ||
      pathname.includes('/dist/renderer-lyric/') ||
      pathname.includes('/dist/user-api/')
  } catch {
    return false
  }
}

export const isExternalNavigation = (url: string): boolean => isHttpUrl(url)
