import { describe, expect, it } from 'vitest'
import { CMMON_EVENT_NAME, WIN_LYRIC_RENDERER_EVENT_NAME, WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { assertLyricIpcChannel, isLyricIpcChannel } from '@shared/lyricIpc'

describe('桌面歌词 IPC 白名单', () => {
  it('允许歌词窗口与主题事件', () => {
    expect(isLyricIpcChannel(WIN_LYRIC_RENDERER_EVENT_NAME.get_config)).toBe(true)
    expect(isLyricIpcChannel(WIN_LYRIC_RENDERER_EVENT_NAME.request_main_window_channel)).toBe(true)
    expect(isLyricIpcChannel(CMMON_EVENT_NAME.theme_change)).toBe(true)
    expect(assertLyricIpcChannel(WIN_LYRIC_RENDERER_EVENT_NAME.get_config)).toBe(WIN_LYRIC_RENDERER_EVENT_NAME.get_config)
  })

  it('拒绝主窗口能力、文件能力与未知 channel', () => {
    expect(isLyricIpcChannel(WIN_MAIN_RENDERER_EVENT_NAME.close)).toBe(false)
    expect(isLyricIpcChannel('fmd:fs:request')).toBe(false)
    expect(isLyricIpcChannel('unknown_channel')).toBe(false)
    expect(() => assertLyricIpcChannel(WIN_MAIN_RENDERER_EVENT_NAME.close)).toThrow('Blocked lyric IPC channel')
  })
})
