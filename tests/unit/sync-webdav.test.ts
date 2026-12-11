import { describe, expect, it } from 'vitest'
import {
  buildWebDavAuthHeader,
  isSyncableSettingKey,
  isWebDavUrlValid,
  normalizeWebDavRoot,
  WEBDAV_DEFAULT_ROOT,
} from '@shared/syncWebdav'

describe('WebDAV 配置校验', () => {
  it('只接受 http(s) 地址', () => {
    expect(isWebDavUrlValid('https://dav.example.com/root')).toBe(true)
    expect(isWebDavUrlValid('http://127.0.0.1:8080/dav')).toBe(true)
    expect(isWebDavUrlValid('http://localhost:8080/dav')).toBe(true)
    expect(isWebDavUrlValid('http://[::1]:8080/dav')).toBe(true)
    expect(isWebDavUrlValid('http://dav.example.com/root')).toBe(false)
    expect(isWebDavUrlValid('http://192.168.1.10/dav')).toBe(false)
    expect(isWebDavUrlValid('ftp://dav.example.com')).toBe(false)
    expect(isWebDavUrlValid('not-a-url')).toBe(false)
    expect(isWebDavUrlValid('javascript:alert(1)')).toBe(false)
  })

  it('规范化远程目录并拒绝路径穿越', () => {
    expect(normalizeWebDavRoot('')).toBe(WEBDAV_DEFAULT_ROOT)
    expect(normalizeWebDavRoot('/free-musicdock/sync/')).toBe('free-musicdock/sync')
    expect(normalizeWebDavRoot('a/../b')).toBe(null)
    expect(normalizeWebDavRoot('./a')).toBe(null)
  })

  it('按需生成 Basic 认证头', () => {
    expect(buildWebDavAuthHeader('', '')).toBeUndefined()
    expect(buildWebDavAuthHeader('alice', 'secret')).toBe(`Basic ${Buffer.from('alice:secret').toString('base64')}`)
  })
})

describe('可同步设置范围', () => {
  it('排除设备相关、凭据与内部设置', () => {
    expect(isSyncableSettingKey('sync.webdav.password')).toBe(false)
    expect(isSyncableSettingKey('openAPI.token')).toBe(false)
    expect(isSyncableSettingKey('diagnostics.crashReport')).toBe(false)
    expect(isSyncableSettingKey('download.savePath')).toBe(false)
    expect(isSyncableSettingKey('player.volume')).toBe(false)
    expect(isSyncableSettingKey('desktopLyric.x')).toBe(false)
    expect(isSyncableSettingKey('common.isAgreePact')).toBe(false)
    expect(isSyncableSettingKey('version')).toBe(false)
  })

  it('包含跨设备有意义的设置', () => {
    expect(isSyncableSettingKey('common.langId')).toBe(true)
    expect(isSyncableSettingKey('player.playQuality')).toBe(true)
    expect(isSyncableSettingKey('desktopLyric.style.fontSize')).toBe(true)
    expect(isSyncableSettingKey('list.addMusicLocationType')).toBe(true)
    expect(isSyncableSettingKey('theme.id')).toBe(true)
  })
})
