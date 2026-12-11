// 桌面歌词窗口允许使用的 IPC 最小集合，保持纯函数便于独立测试。

import { CMMON_EVENT_NAME, WIN_LYRIC_RENDERER_EVENT_NAME } from '@common/ipcNames'

export type LyricIpcChannel =
  | typeof CMMON_EVENT_NAME.theme_change
  | typeof WIN_LYRIC_RENDERER_EVENT_NAME[keyof typeof WIN_LYRIC_RENDERER_EVENT_NAME]

const lyricChannels = new Set<string>([
  CMMON_EVENT_NAME.theme_change,
  ...Object.values(WIN_LYRIC_RENDERER_EVENT_NAME),
])

export const isLyricIpcChannel = (channel: unknown): channel is LyricIpcChannel => {
  return typeof channel === 'string' && lyricChannels.has(channel)
}

export const assertLyricIpcChannel = (channel: unknown): LyricIpcChannel => {
  if (!isLyricIpcChannel(channel)) throw new Error(`Blocked lyric IPC channel: ${String(channel)}`)
  return channel
}
