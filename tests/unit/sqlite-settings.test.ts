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
})
