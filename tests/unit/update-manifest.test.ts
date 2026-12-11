import { describe, expect, it } from 'vitest'
import {
  compareVersions,
  isValidVersion,
  parseUpdateManifest,
  selectUpdate,
  type UpdateManifest,
} from '@domain/update/manifest'

const createManifest = (overrides: Partial<UpdateManifest> = {}): UpdateManifest => ({
  version: '1.2.0',
  desc: 'notes',
  history: [],
  channel: 'stable',
  rollback: null,
  platforms: {
    'darwin-arm64': { url: 'https://example.com/app-1.2.0.dmg', sha256: 'a'.repeat(64), size: 1024 },
  },
  ...overrides,
})

describe('版本比较', () => {
  it('比较主版本、次版本与补丁版本', () => {
    expect(compareVersions('1.2.3', '1.2.4')).toBe(-1)
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1)
    expect(compareVersions('v2.0.0', '2.0.0')).toBe(0)
  })

  it('预发布版本低于正式版本', () => {
    expect(compareVersions('1.2.0-beta.1', '1.2.0')).toBe(-1)
    expect(compareVersions('1.2.0', '1.2.0-beta.1')).toBe(1)
    expect(compareVersions('1.2.0-beta.2', '1.2.0-beta.10')).toBe(-1)
  })

  it('拒绝非法版本', () => {
    expect(isValidVersion('1.2.0')).toBe(true)
    expect(isValidVersion('abc')).toBe(false)
    expect(() => compareVersions('abc', '1.0.0')).toThrow()
  })
})

describe('更新清单校验', () => {
  it('补全默认字段', () => {
    const manifest = parseUpdateManifest({ version: '1.0.0' })
    expect(manifest).toMatchObject({
      version: '1.0.0',
      desc: '',
      history: [],
      channel: 'stable',
      rollback: null,
      platforms: {},
    })
  })

  it('校验产物 URL、sha256 与大小', () => {
    expect(parseUpdateManifest({
      version: '1.0.0',
      platforms: { 'darwin-arm64': { url: 'https://example.com/a.dmg', sha256: 'B'.repeat(64), size: 10 } },
    }).platforms['darwin-arm64']).toEqual({
      url: 'https://example.com/a.dmg',
      sha256: 'b'.repeat(64),
      size: 10,
    })

    expect(() => parseUpdateManifest({ version: '1.0.0', platforms: { x: { url: 'ftp://a' } } })).toThrow()
    expect(() => parseUpdateManifest({ version: '1.0.0', platforms: { x: { url: 'https://a', sha256: 'bad' } } })).toThrow()
    expect(() => parseUpdateManifest({ version: '1.0.0', platforms: { x: { url: 'https://a', size: -1 } } })).toThrow()
  })

  it('拒绝非法通道与平台结构', () => {
    expect(() => parseUpdateManifest({ version: '1.0.0', channel: 'nightly' })).toThrow()
    expect(() => parseUpdateManifest({ version: '1.0.0', platforms: [] })).toThrow()
    expect(() => parseUpdateManifest({ version: '' })).toThrow()
  })
})

describe('更新决策', () => {
  it('有更高版本与平台产物时更新', () => {
    expect(selectUpdate(createManifest(), {
      currentVersion: '1.1.0',
      channel: 'stable',
      platformKey: 'darwin-arm64',
    })).toMatchObject({ action: 'update', version: '1.2.0' })
  })

  it('同版本或更低版本视为最新', () => {
    expect(selectUpdate(createManifest(), { currentVersion: '1.2.0', channel: 'stable', platformKey: 'darwin-arm64' }))
      .toEqual({ action: 'none', reason: 'latest' })
    expect(selectUpdate(createManifest(), { currentVersion: '1.3.0', channel: 'stable', platformKey: 'darwin-arm64' }))
      .toEqual({ action: 'none', reason: 'latest' })
  })

  it('stable 通道不接受 beta 清单，beta 通道接受', () => {
    const beta = createManifest({ channel: 'beta' })
    expect(selectUpdate(beta, { currentVersion: '1.1.0', channel: 'stable', platformKey: 'darwin-arm64' }))
      .toEqual({ action: 'none', reason: 'channel' })
    expect(selectUpdate(beta, { currentVersion: '1.1.0', channel: 'beta', platformKey: 'darwin-arm64' }))
      .toMatchObject({ action: 'update' })
  })

  it('缺少当前平台产物时不更新', () => {
    expect(selectUpdate(createManifest(), { currentVersion: '1.1.0', channel: 'stable', platformKey: 'win32-x64' }))
      .toEqual({ action: 'none', reason: 'no-artifact' })
  })

  it('命中 rollback.from 时优先回滚到更低版本', () => {
    const manifest = createManifest({
      version: '1.4.0',
      rollback: { from: '1.3.0', to: '1.2.0', reason: 'crash' },
    })
    expect(selectUpdate(manifest, { currentVersion: '1.3.0', channel: 'stable', platformKey: 'darwin-arm64' }))
      .toMatchObject({ action: 'rollback', version: '1.2.0', reason: 'crash' })
    expect(selectUpdate(manifest, { currentVersion: '1.2.0', channel: 'stable', platformKey: 'darwin-arm64' }))
      .toMatchObject({ action: 'update', version: '1.4.0' })
  })
})
