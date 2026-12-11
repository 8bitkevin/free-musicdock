import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createKysely,
  importMissingSettings,
  openSqliteDatabase,
  SqliteSettingsStore,
  type OpenedSqliteDatabase,
  type SqliteKysely,
} from '../../src/infrastructure/sqlite'

let root: string
let databasePath: string
let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null
let store: SqliteSettingsStore

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-settings-'))
  databasePath = path.join(root, 'free-musicdock.db')
  opened = openSqliteDatabase({ filePath: databasePath })
  kysely = createKysely(opened.db)
  store = new SqliteSettingsStore(kysely, { debounceMs: 60_000, now: () => 1000 })
})

afterEach(async() => {
  await store.flush().catch(() => {})
  await kysely?.destroy().catch(() => {})
  kysely = null
  try {
    opened?.close()
  } catch {
    // Kysely 可能已关闭底层连接
  }
  opened = null
  rmSync(root, { recursive: true, force: true })
})

describe('SqliteSettingsStore', () => {
  it('读写基础类型与嵌套对象', async() => {
    await store.setMany({
      'common.langId': 'zh-cn',
      'common.isShowAnimation': true,
      'player.volume': 0.8,
      'network.proxy': { host: '127.0.0.1', port: 1080 },
      'player.mediaDeviceId': null,
    })

    expect(await store.get('common.langId')).toBe('zh-cn')
    expect(await store.get('network.proxy')).toEqual({ host: '127.0.0.1', port: 1080 })
    expect(await store.loadAll()).toMatchObject({
      'common.langId': 'zh-cn',
      'common.isShowAnimation': true,
      'player.volume': 0.8,
    })
  })

  it('去抖写入在 flush 前不落库', async() => {
    store.set({ 'common.langId': 'en-us' })
    store.set({ 'player.volume': 0.5 })
    expect(await store.loadAll()).toEqual({})

    await store.flush()
    expect(await store.loadAll()).toEqual({
      'common.langId': 'en-us',
      'player.volume': 0.5,
    })
  })

  it('跳过损坏的 JSON 行', async() => {
    await store.setMany({ 'common.langId': 'zh-cn' })
    opened?.db.prepare('INSERT INTO setting (key, value_json, updated_at, hlc) VALUES (?, ?, ?, ?)')
      .run('broken.key', '{not-json', 1, null)

    expect(await store.loadAll()).toEqual({ 'common.langId': 'zh-cn' })
    expect(await store.get('broken.key')).toBeUndefined()
  })

  it('逐 key 导入只补齐缺失项', async() => {
    await store.setMany({ 'common.langId': 'zh-cn' })
    const count = await importMissingSettings(store, {
      'common.langId': 'en-us',
      'player.volume': 0.6,
    })

    expect(count).toBe(1)
    expect(await store.loadAll()).toEqual({
      'common.langId': 'zh-cn',
      'player.volume': 0.6,
    })
  })

  it('支持删除指定 key', async() => {
    await store.setMany({ a: '1', b: '2' })
    await store.remove(['a'])
    expect(await store.loadAll()).toEqual({ b: '2' })
  })

  it('敏感设置以带版本密文落库，读取时透明解密', async() => {
    const secureStore = new SqliteSettingsStore(kysely!, {
      secretCodec: {
        encrypt: value => Buffer.from(`encrypted:${value}`).toString('base64'),
        decrypt: value => {
          const decoded = Buffer.from(value, 'base64').toString('utf8')
          if (!decoded.startsWith('encrypted:')) throw new Error('invalid ciphertext')
          return decoded.slice('encrypted:'.length)
        },
      },
    })
    await secureStore.setMany({
      'sync.webdav.password': 'dav-secret',
      'openAPI.token': 'control-secret',
      'openAPI.readToken': 'read-secret',
      'common.langId': 'zh-cn',
    })

    const rows = opened!.db.prepare("SELECT key, value_json FROM setting WHERE key LIKE 'sync.webdav.password' OR key LIKE 'openAPI.%'").all() as Array<{ value_json: string }>
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.value_json).toContain('fmd-secret:v1:')
      expect(row.value_json).not.toMatch(/dav-secret|control-secret|read-secret/)
    }
    expect(await secureStore.loadAll()).toMatchObject({
      'sync.webdav.password': 'dav-secret',
      'openAPI.token': 'control-secret',
      'openAPI.readToken': 'read-secret',
    })
  })

  it('旧明文秘密在读取后自动迁移为密文', async() => {
    opened!.db.prepare('INSERT INTO setting (key, value_json, updated_at, hlc) VALUES (?, ?, ?, ?)')
      .run('sync.webdav.password', JSON.stringify('legacy-secret'), 1, null)
    const secureStore = new SqliteSettingsStore(kysely!, {
      secretCodec: {
        encrypt: value => Buffer.from(value).toString('base64'),
        decrypt: value => Buffer.from(value, 'base64').toString('utf8'),
      },
    })

    expect(await secureStore.get('sync.webdav.password')).toBe('legacy-secret')
    const row = opened!.db.prepare('SELECT value_json FROM setting WHERE key = ?').get('sync.webdav.password') as { value_json: string }
    expect(row.value_json).toContain('fmd-secret:v1:')
    expect(row.value_json).not.toContain('legacy-secret')
  })

  it('加密失败不阻塞普通设置，后续去抖写入可以恢复', async() => {
    const secureStore = new SqliteSettingsStore(kysely!, {
      debounceMs: 60_000,
      secretCodec: {
        encrypt: () => { throw new Error('keychain locked') },
        decrypt: () => { throw new Error('keychain locked') },
      },
    })
    await expect(secureStore.setMany({
      'openAPI.token': 'secret',
      'common.langId': 'zh-cn',
    })).rejects.toThrow('keychain locked')
    expect(await secureStore.get('common.langId')).toBe('zh-cn')

    secureStore.set({ 'openAPI.token': 'secret' })
    await expect(secureStore.flush()).rejects.toThrow('keychain locked')
    secureStore.set({ 'player.volume': 0.7 })
    await secureStore.flush()
    expect(await secureStore.get('player.volume')).toBe(0.7)
  })

  it('解密失败回退为空字符串', async() => {
    const secureStore = new SqliteSettingsStore(kysely!, {
      secretCodec: {
        encrypt: value => Buffer.from(value).toString('base64'),
        decrypt: () => { throw new Error('keychain locked') },
      },
    })
    await secureStore.setMany({ 'openAPI.token': 'secret' })
    expect(await secureStore.get('openAPI.token')).toBe('')
    expect(await secureStore.loadAll()).toMatchObject({ 'openAPI.token': '' })
  })
})
