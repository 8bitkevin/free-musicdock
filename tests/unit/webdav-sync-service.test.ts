import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SyncEngine } from '@domain/sync/engine'
import { PersistentSyncQueue } from '@root/infrastructure/sync/persistentQueue'
import { WebDavStore, type WebDavHttp } from '@root/infrastructure/sync/webdav'
import { WebDavSyncService } from '@root/infrastructure/sync/webdavSyncService'
import {
  createKysely,
  createRepositories,
  openSqliteDatabase,
  type OpenedSqliteDatabase,
  type Repositories,
  type SqliteKysely,
} from '@root/infrastructure/sqlite'

interface RepoHandle {
  dir: string
  opened: OpenedSqliteDatabase
  kysely: SqliteKysely
  repos: Repositories
}

const handles: RepoHandle[] = []

const createRepo = (): RepoHandle => {
  const dir = mkdtempSync(path.join(tmpdir(), 'fmd-webdav-sync-'))
  const opened = openSqliteDatabase({ filePath: path.join(dir, 'free-musicdock.db') })
  const kysely = createKysely(opened.db)
  const handle = { dir, opened, kysely, repos: createRepositories(kysely) }
  handles.push(handle)
  return handle
}

afterEach(async() => {
  for (const handle of handles.splice(0)) {
    await handle.kysely.destroy().catch(() => {})
    try {
      handle.opened.close()
    } catch {}
    rmSync(handle.dir, { recursive: true, force: true })
  }
})

const createFakeDav = () => {
  const dirs = new Set<string>()
  const files = new Map<string, string>()
  let down = false
  const http: WebDavHttp = {
    async request(request) {
      if (down) return { status: 503, body: '' }
      const parent = request.url.slice(0, request.url.lastIndexOf('/'))
      if (request.method === 'MKCOL') {
        dirs.add(request.url)
        return { status: 201, body: '' }
      }
      if (request.method === 'PUT') {
        if (!dirs.has(parent)) return { status: 409, body: '' }
        files.set(request.url, request.body ?? '')
        return { status: 201, body: '' }
      }
      if (request.method === 'PROPFIND') {
        const dirUrl = request.url.replace(/\/+$/, '')
        const children = [...files.keys()].filter(url => url.slice(0, url.lastIndexOf('/')) === dirUrl)
        const responses = children.map(url => `<d:response><d:href>${new URL(url).pathname}</d:href></d:response>`).join('')
        return { status: 207, body: `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>` }
      }
      const body = files.get(request.url)
      return body == null ? { status: 404, body: '' } : { status: 200, body }
    },
  }
  return { http, setDown: (value: boolean) => { down = value } }
}

describe('WebDavSyncService', () => {
  it('双端经 WebDAV 交换 oplog 后收敛，并支持离线重试', async() => {
    const dav = createFakeDav()
    const repoA = createRepo()
    const repoB = createRepo()

    let aNow = 1000
    let bNow = 1000
    const queueA = new PersistentSyncQueue(repoA.repos.syncOplog, 'a', new SyncEngine<string>({ nodeId: 'a', now: () => aNow }))
    const queueB = new PersistentSyncQueue(repoB.repos.syncOplog, 'b', new SyncEngine<string>({ nodeId: 'b', now: () => bNow }))
    await queueA.restore()
    await queueB.restore()

    const storeA = new WebDavStore('https://dav.test/root', dav.http)
    const storeB = new WebDavStore('https://dav.test/root', dav.http)
    const receivedByA: string[] = []
    const syncA = new WebDavSyncService(storeA, queueA, 'a', {
      conflicts: repoA.repos.syncConflicts,
      onRemoteOps: ops => { for (const op of ops) receivedByA.push(`${op.entity}:${op.entityId}`) },
    })
    const syncB = new WebDavSyncService(storeB, queueB, 'b')

    await queueA.set('list', '1', 'from-a')
    await queueB.set('list', '1', 'from-b')

    expect(await syncA.sync(['a', 'b'])).toMatchObject({ ok: true, pushed: 1, conflicts: [] })
    expect((await syncB.sync(['a', 'b'])).ok).toBe(true)
    const finalA = await syncA.sync(['a', 'b'])
    expect(finalA.conflicts).toHaveLength(1)
    expect(await repoA.repos.syncConflicts.count()).toBe(1)
    expect(receivedByA).toEqual(['list:1'])

    expect(queueA.get('list', '1')?.value).toBe('from-b')
    expect(queueB.get('list', '1')?.value).toBe('from-b')
    expect(queueA.pendingOps()).toHaveLength(0)
    expect(queueB.pendingOps()).toHaveLength(0)

    // 离线：推送失败时保留 pending，恢复后补传，对端可拉到新值。
    aNow = 2000
    await queueA.set('list', '1', 'offline-a')
    dav.setDown(true)
    const offline = await syncA.sync(['a', 'b'])
    expect(offline.ok).toBe(false)
    expect(queueA.pendingOps()).toHaveLength(1)

    dav.setDown(false)
    const retry = await syncA.sync(['a', 'b'])
    expect(retry).toMatchObject({ ok: true, pushed: 1 })
    expect(queueA.pendingOps()).toHaveLength(0)

    await syncB.sync(['a', 'b'])
    expect(queueB.get('list', '1')?.value).toBe('offline-a')
  })

  it('通过 WebDAV 目录发现对端，并在未传 peerIds 时自动同步', async() => {
    const dav = createFakeDav()
    const repoA = createRepo()
    const repoB = createRepo()

    const queueA = new PersistentSyncQueue(repoA.repos.syncOplog, 'a', new SyncEngine<string>({ nodeId: 'a', now: () => 1000 }))
    const queueB = new PersistentSyncQueue(repoB.repos.syncOplog, 'b', new SyncEngine<string>({ nodeId: 'b', now: () => 1000 }))
    await queueA.restore()
    await queueB.restore()

    const syncA = new WebDavSyncService(new WebDavStore('https://dav.test/root', dav.http), queueA, 'a', { conflicts: repoA.repos.syncConflicts })
    const syncB = new WebDavSyncService(new WebDavStore('https://dav.test/root', dav.http), queueB, 'b')

    await queueB.set('list', '1', 'from-b')
    expect(await syncB.sync(['a'])).toMatchObject({ ok: true, pushed: 1 })

    expect(await syncA.discoverPeers()).toEqual(['b'])
    expect(await syncB.discoverPeers()).toEqual([])

    await queueA.set('list', '1', 'from-a')
    const round = await syncA.sync()
    expect(round).toMatchObject({ ok: true, pushed: 1 })
    expect(round.conflicts).toHaveLength(1)
    expect(await repoA.repos.syncConflicts.count()).toBe(1)
    expect(queueA.get('list', '1')?.value).toBe('from-b')
    expect(await syncB.discoverPeers()).toEqual(['a'])

    await syncB.sync()
    expect(queueB.get('list', '1')?.value).toBe('from-b')
  })
})
