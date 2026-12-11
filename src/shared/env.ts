// 环境变量的类型与校验集中在这里，Main、构建配置与测试共用同一份解析逻辑。
// 该模块保持纯函数，不直接读取 process.env，便于单测与后续替换运行时来源。

export type AppEnvName = 'development' | 'production' | 'test'

export interface AppEnvSource {
  NODE_ENV?: string | undefined
  ELECTRON_RENDERER_URL?: string | undefined
  ELECTRON_DISABLE_SECURITY_WARNINGS?: string | undefined
}

export interface AppEnv {
  name: AppEnvName
  isDev: boolean
  isProd: boolean
  isTest: boolean
  /** electron-vite dev 注入的渲染进程地址；未设置时为 null */
  rendererUrl: string | null
  disableSecurityWarnings: boolean
}

const appEnvNames = new Set<string>(['development', 'production', 'test'])

const parseBoolean = (value: string, key: keyof AppEnvSource): boolean => {
  const normalized = value.trim().toLowerCase()
  if (normalized === '' || normalized === '0' || normalized === 'false') return false
  if (normalized === '1' || normalized === 'true') return true
  throw new Error(`Invalid ${key}: "${value}"`)
}

const parseRendererUrl = (value: string | undefined): string | null => {
  const url = value?.trim()
  if (!url) return null

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`Invalid ELECTRON_RENDERER_URL: "${url}"`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`ELECTRON_RENDERER_URL must use http(s): "${url}"`)
  }
  return url.replace(/\/+$/, '')
}

export const parseAppEnv = (source: AppEnvSource = {}): AppEnv => {
  // 与旧行为保持一致：未显式设置时视为生产环境
  const name = source.NODE_ENV?.trim() || 'production'
  if (!appEnvNames.has(name)) throw new Error(`Invalid NODE_ENV: "${name}"`)

  const envName = name as AppEnvName
  return {
    name: envName,
    isDev: envName === 'development',
    isProd: envName === 'production',
    isTest: envName === 'test',
    rendererUrl: parseRendererUrl(source.ELECTRON_RENDERER_URL),
    disableSecurityWarnings: source.ELECTRON_DISABLE_SECURITY_WARNINGS == null
      ? false
      : parseBoolean(source.ELECTRON_DISABLE_SECURITY_WARNINGS, 'ELECTRON_DISABLE_SECURITY_WARNINGS'),
  }
}
