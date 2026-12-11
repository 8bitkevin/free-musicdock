// 自定义源脚本头部 manifest 解析：@name / @version / @network 等。
// 保持纯函数，不依赖 Electron / Node。

export interface UserApiManifest {
  name: string
  description: string
  author: string
  homepage: string
  version: string
  network?: string[]
}

const fieldLimits = {
  name: 24,
  description: 36,
  author: 56,
  homepage: 1024,
  version: 36,
  network: 2048,
} as const

type FieldName = keyof typeof fieldLimits

const defaultName = (): string => `user_api_${new Date().toLocaleString()}`

const parseHeaderInfo = (header: string): Partial<Record<FieldName, string>> => {
  const infos: Partial<Record<FieldName, string>> = {}
  const rxp = /^\s?\*\s?@(\w+)\s(.+)$/
  for (const line of header.split(/\r?\n/)) {
    const result = rxp.exec(line)
    if (!result) continue
    const key = result[1] as FieldName
    if (!(key in fieldLimits)) continue
    const value = result[2]
    if (value == null) continue
    infos[key] = value.trim()
  }
  return infos
}

const truncate = (value: string, limit: number): string => {
  return value.length > limit ? `${value.substring(0, limit)}...` : value
}

export const parseUserApiManifest = (script: string): UserApiManifest => {
  const result = /^\/\*[\s\S]+?\*\//.exec(script)
  if (!result) throw new Error('无效的自定义源文件')

  const infos = parseHeaderInfo(result[0])
  const networkRaw = infos.network?.trim()
  const network = networkRaw
    ? [...new Set(networkRaw.split(/[\s,]+/).filter(Boolean))]
    : undefined

  return {
    name: truncate(infos.name ?? '', fieldLimits.name) || defaultName(),
    description: truncate(infos.description ?? '', fieldLimits.description),
    author: truncate(infos.author ?? '', fieldLimits.author),
    homepage: truncate(infos.homepage ?? '', fieldLimits.homepage),
    version: truncate(infos.version ?? '', fieldLimits.version),
    network,
  }
}
