// 仅 Main 使用的进程/系统信息与日志。渲染层请使用 preload 注入的 window.fmd.env。

import log from 'electron-log/node'
import os from 'node:os'

export const isWin = process.platform == 'win32'
export const isMac = process.platform == 'darwin'
export const isProd = process.env.NODE_ENV == 'production'

export const getPlatform = (platform: NodeJS.Platform = process.platform) => {
  return platform == 'win32' ? 'windows' : 'mac'
}

export const getOSVersion = (): string => {
  const release = os.release()
  const versionMatch = /^(\d+)/.exec(release)

  return versionMatch?.[1] || release
}

export { log }
