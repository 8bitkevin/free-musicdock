// 桌面环境信息：由 preload 注入，渲染层不再依赖 process。

export const platform = window.fmd.env.platform
export const arch = window.fmd.env.arch
export const appVersion = window.fmd.env.appVersion
export const isProd = window.fmd.env.isProd
export const isMac = platform === 'darwin'
export const isWin = platform === 'win32'
