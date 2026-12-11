// 歌词窗口的平台信息来自主进程注入的 URL 参数，不依赖 Node 的 process。

export const isWin = /os=windows/.test(window.location.search)
export const isMac = /os=mac/.test(window.location.search)
