import { describe, expect, it } from 'vitest'
import {
  isKnownIpcChannel,
  isTrustedRendererUrl,
  parseIpcPayload,
} from '@shared/contracts/ipc'
import { DATA_KEYS } from '@common/constants'

describe('parseIpcPayload', () => {
  it('接受已登记的合法 payload', () => {
    expect(parseIpcPayload('winMain_fullscreen', true)).toEqual({ ok: true, value: true })
    expect(parseIpcPayload('winMain_set_ignore_mouse_events', false)).toEqual({ ok: true, value: false })
    expect(parseIpcPayload('winMain_get_data', DATA_KEYS.playInfo)).toEqual({ ok: true, value: DATA_KEYS.playInfo })
    expect(parseIpcPayload('winMain_save_data', {
      path: DATA_KEYS.playInfo,
      data: { foo: 'bar' },
    })).toEqual({
      ok: true,
      value: { path: DATA_KEYS.playInfo, data: { foo: 'bar' } },
    })
    expect(parseIpcPayload('winMain_download_list_remove', ['a'])).toEqual({ ok: true, value: ['a'] })
  })

  it('拒绝未登记的 channel', () => {
    expect(parseIpcPayload('unknown_channel', null)).toEqual({
      ok: false,
      error: 'Unknown IPC channel: unknown_channel',
    })
  })

  it('拒绝非法 payload', () => {
    expect(parseIpcPayload('winMain_fullscreen', 'yes').ok).toBe(false)
    expect(parseIpcPayload('winMain_get_data', 'not-a-data-key').ok).toBe(false)
    expect(parseIpcPayload('winMain_save_data', { path: DATA_KEYS.playInfo }).ok).toBe(false)
    expect(parseIpcPayload('winMain_download_list_remove', [1]).ok).toBe(false)
  })

  it('合法 channel 未定义 schema 时保持原样', () => {
    const payload = { any: 'shape' }
    expect(parseIpcPayload('player_list_add', payload)).toEqual({ ok: true, value: payload })
  })
})

describe('isKnownIpcChannel', () => {
  it('只接受契约中的 channel', () => {
    expect(isKnownIpcChannel('winMain_fullscreen')).toBe(true)
    expect(isKnownIpcChannel('not_registered')).toBe(false)
    expect(isKnownIpcChannel(123)).toBe(false)
  })
})

describe('isTrustedRendererUrl', () => {
  it('信任应用自身页面', () => {
    expect(isTrustedRendererUrl('file:///app/dist/renderer/index.html')).toBe(true)
    expect(isTrustedRendererUrl('http://localhost:5173/index.html', 'http://localhost:5173')).toBe(true)
  })

  it('拒绝外部页面与空地址', () => {
    expect(isTrustedRendererUrl('')).toBe(false)
    expect(isTrustedRendererUrl('https://evil.example/index.html')).toBe(false)
    expect(isTrustedRendererUrl('http://localhost:5173/index.html')).toBe(false)
    expect(isTrustedRendererUrl('http://localhost:5173/index.html', 'http://localhost:5174')).toBe(false)
  })
})
