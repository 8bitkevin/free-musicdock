import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SyncEngine } from '@domain/sync/engine'
import { PersistentSyncQueue } from '@root/infrastructure/sync/persistentQueue'
import {
  createKysely,
  createRepositories,
  openSqliteDatabase,
  type OpenedSqliteDatabase,
  type Repositories,
  type SqliteKysely,
} from '@root/infrastructure/sqlite'

let root: string
let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null
let repos: Repositories

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-sync-queue-'))
  opened = openSqliteDatabase({ filePath: path.join(root, 'free-musicdock.db') })
  kysely = createKysely(opened.db)
  repos = createRepositories(kysely)
})

afterEach(async() => {
  await kysely?.destroy().catch(() => {})
  kysely = null
  try {
    opened?.close()
  } catch {}
  opened = null
  rmSync(root, { recursive: true, force: true })
})

describe('PersistentSyncQueue', () => {
  it('重启后恢复待同步队列，确认后裁剪 oplog', async() => {
    const engine1 = new SyncEngine<string>({ nodeId: 'n1', now: () => 1000 })
    const queue1 = new PersistentSyncQueue(repos.syncOplog, 'n1', engine1)
    await queue1.restore()
    await queue1.set('list', '1', 'a')
    expect(queue1.pendingOps()).toHaveLength(1)
    expect(await repos.syncOplog.count('n1')).toBe(1)

    const engine2 = new SyncEngine<string>({ nodeId: 'n1', now: () => 2000 })
    const queue2 = new PersistentSyncQueue(repos.syncOplog, 'n1', engine2)
    await queue2.restore()
    expect(queue2.pendingOps()).toHaveLength(1)
    expect(queue2.get('list', '1')?.value).toBe('a')

    const next = await queue2.set('list', '1', 'b')
    // 恢复后序号继续递增，不能生成重复 op id
    expect(next.id).toBe('n1:2')
    expect(queue2.pendingOps()).toHaveLength(2)

    await queue2.acknowledge(queue2.pendingOps().map(op => op.id))
    expect(queue2.pendingOps()).toHaveLength(0)
    expect(await repos.syncOplog.count('n1')).toBe(0)

    const engine3 = new SyncEngine<string>({ nodeId: 'n1', now: () => 3000 })
    const queue3 = new PersistentSyncQueue(repos.syncOplog, 'n1', engine3)
    await queue3.restore()
    expect(queue3.pendingOps()).toHaveLength(0)
    expect(queue3.get('list', '1')).toBe(null)
  })
})
