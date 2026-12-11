import { describe, expect, it } from 'vitest'
import { sha256Hex, verifyPluginIntegrity } from '../../src/infrastructure/plugin-runtime/integrity'
import { PluginInstallStore } from '../../src/infrastructure/plugin-runtime/install'
import {
  parsePluginManifest,
  summarizePluginPermissions,
  type PluginManifest,
} from '../../src/infrastructure/plugin-runtime/manifest'

const script = 'module.exports = { search() {} }'
const checksum = sha256Hex(script)

const makeManifest = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'com.example.source',
  name: 'Example Source',
  version: '1.0.0',
  apiVersion: 1,
  permissions: {
    network: ['API.EXAMPLE.COM', 'https://*.examplecdn.com/path'],
    actions: ['musicUrl', 'lyric'],
  },
  entry: 'index.js',
  sha256: checksum.toUpperCase(),
  ...overrides,
})

const parse = (overrides: Record<string, unknown> = {}): PluginManifest =>
  parsePluginManifest(makeManifest(overrides))

describe('parsePluginManifest', () => {
  it('解析 docs 示例并归一化权限', () => {
    const manifest = parse()

    expect(manifest).toMatchObject({
      id: 'com.example.source',
      name: 'Example Source',
      version: '1.0.0',
      apiVersion: 1,
      entry: 'index.js',
      sha256: checksum,
      permissions: {
        network: ['api.example.com', '*.examplecdn.com'],
        actions: ['musicUrl', 'lyric'],
      },
    })
  })

  it('权限缺省为空数组，网络去重', () => {
    expect(parse({ permissions: undefined }).permissions).toEqual({ network: [], actions: [] })
    expect(parse({ permissions: { network: ['a.com', 'A.COM'], actions: ['pic', 'pic'] } }).permissions).toEqual({
      network: ['a.com'],
      actions: ['pic'],
    })
  })

  it('拒绝非法 id/version/apiVersion/entry/sha256/network', () => {
    expect(() => parse({ id: 'Com.Example' })).toThrow(/plugin manifest/i)
    expect(() => parse({ version: '1.0' })).toThrow(/plugin manifest/i)
    expect(() => parse({ apiVersion: 2 })).toThrow(/apiVersion/i)
    expect(() => parse({ entry: '../evil.js' })).toThrow(/plugin manifest/i)
    expect(() => parse({ entry: 'script.txt' })).toThrow(/plugin manifest/i)
    expect(() => parse({ sha256: 'abc' })).toThrow(/plugin manifest/i)
    expect(() => parse({ permissions: { network: ['bad host'] } })).toThrow(/plugin manifest/i)
    expect(() => parse({ version: '2.0.0', sha256: 'F'.repeat(64) })).not.toThrow()
  })

  it('权限摘要标记通配网络', () => {
    const summary = summarizePluginPermissions(parse({ permissions: { network: ['*'], actions: ['musicUrl'] } }))
    expect(summary).toMatchObject({ network: ['*'], actions: ['musicUrl'], warnings: ['network-wildcard'] })

    expect(summarizePluginPermissions(parse()).warnings).toEqual([])
  })
})

describe('插件完整性校验', () => {
  it('sha256 匹配与大小写', () => {
    expect(sha256Hex('hello')).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
    expect(verifyPluginIntegrity(script, checksum)).toBe(true)
    expect(verifyPluginIntegrity(script, checksum.toUpperCase())).toBe(true)
    expect(verifyPluginIntegrity(script, '0'.repeat(64))).toBe(false)
    expect(verifyPluginIntegrity(script, '')).toBe(false)
  })

  it('安装时校验和不匹配会拒绝', () => {
    const store = new PluginInstallStore()
    expect(() => store.install(parse({ sha256: '0'.repeat(64) }), script)).toThrow(/checksum mismatch/i)
    expect(store.list()).toEqual([])
  })
})

describe('PluginInstallStore', () => {
  it('安装两个版本后可回滚并撤销回滚', () => {
    let now = 1000
    const store = new PluginInstallStore(() => now)
    const first = parse()
    const secondScript = 'module.exports = { search() { return 2 } }'
    const second = parsePluginManifest(makeManifest({
      version: '2.0.0',
      sha256: sha256Hex(secondScript),
    }))

    store.install(first, script)
    now = 2000
    const installed = store.install(second, secondScript)
    expect(installed.manifest.version).toBe('2.0.0')
    expect(installed.previous?.manifest.version).toBe('1.0.0')
    expect(installed.installedAt).toBe(2000)

    expect(store.rollback(first.id)).toBe(true)
    expect(store.get(first.id)?.manifest.version).toBe('1.0.0')
    expect(store.get(first.id)?.previous?.manifest.version).toBe('2.0.0')

    expect(store.rollback(first.id)).toBe(true)
    expect(store.get(first.id)?.manifest.version).toBe('2.0.0')
  })

  it('启用、禁用、卸载与列表排序', () => {
    const store = new PluginInstallStore()
    store.install(parse(), script)
    const otherScript = 'other'
    store.install(parsePluginManifest(makeManifest({
      id: 'com.aaa.first',
      sha256: sha256Hex(otherScript),
    })), otherScript)

    expect(store.disable('com.example.source')).toBe(true)
    expect(store.get('com.example.source')?.enabled).toBe(false)
    expect(store.enable('com.example.source')).toBe(true)
    expect(store.get('com.example.source')?.enabled).toBe(true)

    expect(store.list().map(plugin => plugin.manifest.id)).toEqual(['com.aaa.first', 'com.example.source'])
    expect(store.uninstall('com.aaa.first')).toBe(true)
    expect(store.uninstall('missing')).toBe(false)
    expect(store.list()).toHaveLength(1)

    store.clear()
    expect(store.list()).toEqual([])
  })

  it('首次安装无上一版本，回滚返回 false', () => {
    const store = new PluginInstallStore()
    store.install(parse(), script)

    expect(store.rollback('com.example.source')).toBe(false)
    expect(store.rollback('missing')).toBe(false)
  })

  it('返回副本，外部修改不影响内部状态', () => {
    const store = new PluginInstallStore()
    store.install(parse(), script)
    const plugin = store.get('com.example.source')
    plugin?.manifest.permissions.actions.push('pic')

    expect(store.get('com.example.source')?.manifest.permissions.actions).toEqual(['musicUrl', 'lyric'])
  })
})
