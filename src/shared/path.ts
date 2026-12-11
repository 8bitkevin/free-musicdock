// 渲染层可用的纯路径工具：不依赖 node:path，避免渲染层引入 Node 内置模块。
// 同时兼容 Windows（`\`、盘符）与 POSIX（`/`）路径。

const stripTrailingSeparators = (value: string): string => value.replace(/[\\/]+$/, '')
const stripLeadingSeparators = (value: string): string => value.replace(/^[\\/]+/, '')

const detectSeparator = (values: string[]): string => {
  for (const value of values) {
    if (/^[A-Za-z]:/.test(value) || value.includes('\\')) return '\\'
  }
  return '/'
}

const toSeparator = (value: string, separator: string): string => {
  return separator === '\\' ? value.replace(/\//g, '\\') : value.replace(/\\/g, '/')
}

export const joinPath = (...parts: string[]): string => {
  const values = parts.filter(part => part !== '')
  if (!values.length) return ''

  const separator = detectSeparator(values)
  const normalized = values.map((part, index) => {
    let value = toSeparator(part, separator)
    if (index > 0) value = stripLeadingSeparators(value)
    if (index < values.length - 1) value = stripTrailingSeparators(value)
    return value
  })

  return normalized.join(separator)
}

export const basename = (filePath: string, ext?: string): string => {
  const base = stripTrailingSeparators(filePath).split(/[\\/]/).pop() ?? ''
  if (ext && base.endsWith(ext)) return base.slice(0, -ext.length)
  return base
}

export const extname = (filePath: string): string => {
  const base = basename(filePath)
  const index = base.lastIndexOf('.')
  return index <= 0 ? '' : base.slice(index)
}
