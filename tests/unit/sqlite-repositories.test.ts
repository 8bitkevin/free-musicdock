import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createKysely,
  createRepositories,
  openSqliteDatabase,
  type OpenedSqliteDatabase,
  type Repositories,
  type SqliteKysely,
} from '../../src/infrastructure/sqlite'

let root: string
let databasePath: string
let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null
let repos: Repositories

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-repo-'))
  databasePath = path.join(root, 'free-musicdock.db')
  opened = openSqliteDatabase({ filePath: databasePath })
  kysely = createKysely(opened.db)
  repos = createRepositories(kysely)
})

afterEach(async() => {
  await kysely?.destroy().catch(() => {})
  kysely = null
  try {
    opened?.close()
  } catch {
    // Kysely 的 SqliteDialect 可能已经关闭底层连接
  }
  opened = null
  rmSync(root, { recursive: true, force: true })
})

const seedTracks = async() => {
  await repos.tracks.upsert({ id: 't1', title: 'First Song', artistKey: 'artist-a', album: 'Album', durationMs: 1000 }, 100)
  await repos.tracks.upsert({ id: 't2', title: 'Second Song', artistKey: 'artist-b', durationMs: 2000 }, 200)
}

describe('TrackRepository', () => {
  it('upsert 后可按 id 与标题查询，并更新字段', async() => {
    await repos.tracks.upsert({ id: 't1', title: 'Song', artistKey: 'artist' }, 100)
    expect(await repos.tracks.get('t1')).toMatchObject({ title: 'Song', artist_key: 'artist', duration_ms: 0 })

    await repos.tracks.upsert({ id: 't1', title: 'Song Renamed', artistKey: 'artist', durationMs: 3000 }, 200)
    const updated = await repos.tracks.get('t1')
    expect(updated).toMatchObject({ title: 'Song Renamed', duration_ms: 3000, updated_at: 200 })

    const list = await repos.tracks.searchByTitle('Renamed')
    expect(list.map(item => item.id)).toEqual(['t1'])
  })

  it('保存并读取完整 MusicInfo，普通 upsert 不覆盖兼容 JSON', async() => {
    const info = {
      id: 't3',
      name: 'Full Song',
      singer: 'Artist',
      source: 'kw',
      interval: '03:45',
      meta: { albumName: 'Album', songmid: 'abc123', qualitys: { flac: true } },
    }
    await repos.tracks.upsertMusicInfo(info, 300)
    expect(await repos.tracks.getMusicInfo('t3')).toEqual(info)

    await repos.tracks.upsert({ id: 't3', title: 'Renamed', artistKey: 'Artist' }, 400)
    expect(await repos.tracks.getMusicInfo('t3')).toEqual(info)
    const row = await repos.tracks.get('t3')
    expect(row?.title).toBe('Renamed')
    expect(row?.music_info_json).toBe(JSON.stringify(info))
  })
})

describe('PlaylistRepository', () => {
  it('维护列表顺序、移动与级联删除', async() => {
    await seedTracks()
    await repos.playlists.create({ id: 'p1', name: 'List', kind: 'user' }, 100)

    await repos.playlists.addItem('p1', 't1', 2, 10)
    await repos.playlists.addItem('p1', 't2', 1, 11)
    expect((await repos.playlists.listItems('p1')).map(item => item.trackId)).toEqual(['t2', 't1'])

    await repos.playlists.moveItem('p1', 't1', 0)
    expect((await repos.playlists.listItems('p1')).map(item => item.trackId)).toEqual(['t1', 't2'])

    expect(await repos.playlists.removeItem('p1', 't2')).toBe(1)
    expect((await repos.playlists.listItems('p1')).map(item => item.trackId)).toEqual(['t1'])

    expect(await repos.playlists.remove('p1')).toBe(1)
    expect(await repos.playlists.listItems('p1')).toEqual([])
  })

  it('按顺序返回完整 MusicInfo JSON', async() => {
    await repos.tracks.upsertMusicInfo({ id: 'm1', name: 'One', singer: 'A', source: 'kw', meta: { albumName: 'X' } }, 100)
    await repos.tracks.upsertMusicInfo({ id: 'm2', name: 'Two', singer: 'B', source: 'tx', meta: { albumName: 'Y' } }, 200)
    await repos.playlists.create({ id: 'p2', name: 'List', kind: 'user' }, 100)
    await repos.playlists.addItem('p2', 'm1', 2, 10)
    await repos.playlists.addItem('p2', 'm2', 1, 11)

    const items = await repos.playlists.listMusicInfos<{ id: string, name: string }>('p2')
    expect(items.map(item => item.musicInfo?.id)).toEqual(['m2', 'm1'])
    expect(items.map(item => item.position)).toEqual([1, 2])
    expect(items[0]?.musicInfo?.name).toBe('Two')
  })
})

describe('HistoryRepository', () => {  it('按播放时间倒序返回并支持清空', async() => {
    await seedTracks()
    await repos.history.add({ id: 'h1', trackId: 't1', playedAt: 1000 })
    await repos.history.add({ id: 'h2', trackId: 't2', playedAt: 2000, sourceProvider: 'kw' })

    const recent = await repos.history.recent()
    expect(recent.map(item => item.id)).toEqual(['h2', 'h1'])
    expect(recent[0]).toMatchObject({ title: 'Second Song', sourceProvider: 'kw' })

    expect(await repos.history.clear()).toBe(2)
    expect(await repos.history.recent()).toEqual([])
  })
})

describe('PlaylistRepository user lists', () => {
  it('保存、读取用户列表元数据与顺序', async() => {
    await repos.playlists.saveUserLists([
      { id: 'u1', name: 'A', source: 'kw', sourceListId: '11', locationUpdateTime: 5, position: 0 },
      { id: 'u2', name: 'B', source: null, sourceListId: null, locationUpdateTime: null, position: 1 },
    ], true)

    const lists = await repos.playlists.listUserLists()
    expect(lists.map(list => list.id)).toEqual(['u1', 'u2'])
    expect(lists[0]).toMatchObject({ name: 'A', source: 'kw', sourceListId: '11', locationUpdateTime: 5 })

    await repos.playlists.saveUserLists([
      { id: 'u1', name: 'A2', source: 'tx', sourceListId: '22', locationUpdateTime: 6, position: 1 },
      { id: 'u2', name: 'B', source: null, sourceListId: null, locationUpdateTime: null, position: 0 },
    ], true)
    expect((await repos.playlists.listUserLists()).map(list => list.name)).toEqual(['B', 'A2'])

    await repos.playlists.deleteUserLists(['u1'])
    expect((await repos.playlists.listUserLists()).map(list => list.id)).toEqual(['u2'])
  })
})

describe('PlaylistRepository items', () => {
  it('批量写入歌曲、查询包含关系与位置', async() => {
    await repos.playlists.create({ id: 'p3', name: 'List', kind: 'user' })
    await repos.playlists.addMusicItems('p3', [
      { musicInfo: { id: 'm1', name: 'One', singer: 'A', source: 'kw' }, position: 0 },
      { musicInfo: { id: 'm2', name: 'Two', singer: 'B', source: 'tx' }, position: 1 },
    ])

    expect(await repos.playlists.hasItem('p3', 'm1')).toBe(true)
    expect(await repos.playlists.getItemPosition('p3', 'm2')).toBe(1)
    expect(await repos.playlists.listsContaining('m1')).toEqual(['p3'])
    expect((await repos.playlists.listMusicInfos<{ id: string }>('p3')).map(item => item.musicInfo?.id)).toEqual(['m1', 'm2'])

    await repos.playlists.setItemPositions('p3', ['m2', 'm1'])
    expect((await repos.playlists.listMusicInfos<{ id: string }>('p3')).map(item => item.musicInfo?.id)).toEqual(['m2', 'm1'])

    expect(await repos.playlists.removeItems('p3', ['m1'])).toBe(1)
    expect(await repos.playlists.hasItem('p3', 'm1')).toBe(false)
    expect(await repos.playlists.clearItems('p3')).toBe(1)
  })
})

describe('DownloadRepository', () => {  it('保存、排序、更新、删除与计数', async() => {
    const record = (id: string, position: number, progress = 0) => ({
      id,
      trackId: id,
      status: 'runing',
      statusText: 'Downloading',
      progress,
      downloaded: progress,
      total: 100,
      quality: '320k',
      url: `http://example.com/${id}.mp3`,
      ext: 'mp3',
      fileName: `${id}.mp3`,
      filePath: null,
      isComplete: false,
      musicInfoJson: JSON.stringify({ id, name: id, singer: 's', source: 'kw', meta: {} }),
      position,
    })

    await repos.downloads.upsert([record('d1', 0), record('d2', 1)])
    expect((await repos.downloads.list()).map(row => row.id)).toEqual(['d1', 'd2'])

    await repos.downloads.setPositions([{ id: 'd1', position: 2 }, { id: 'd2', position: 0 }])
    expect((await repos.downloads.list()).map(row => row.id)).toEqual(['d2', 'd1'])

    await repos.downloads.upsert([record('d1', 1, 50)])
    expect((await repos.downloads.list()).find(row => row.id === 'd1')?.progress).toBe(50)
    expect(await repos.downloads.count()).toBe(2)

    expect(await repos.downloads.remove(['d2'])).toBe(1)
    expect(await repos.downloads.count()).toBe(1)
    expect(await repos.downloads.clear()).toBe(1)
    expect(await repos.downloads.count()).toBe(0)
  })
})

describe('MusicOtherSourceRepository', () => {  it('按顺序保存、读取、删除与计数', async() => {
    await repos.musicOtherSources.replace('base', [
      { id: 'a', name: 'A', singer: 'S1', source: 'kw', meta: { albumName: 'X' } },
      { id: 'b', name: 'B', singer: 'S2', source: 'tx', meta: { albumName: 'Y' } },
    ])
    const list = await repos.musicOtherSources.list('base')
    expect(list.map(item => item.id)).toEqual(['a', 'b'])
    expect(list[0]?.meta).toEqual({ albumName: 'X' })
    expect(await repos.musicOtherSources.count()).toBe(2)

    await repos.musicOtherSources.replace('base', [{ id: 'c', name: 'C', singer: 'S3', source: 'wy' }])
    expect((await repos.musicOtherSources.list('base')).map(item => item.id)).toEqual(['c'])

    expect(await repos.musicOtherSources.remove(['base'])).toBe(1)
    expect(await repos.musicOtherSources.count()).toBe(0)
  })
})

describe('SyncConflictRepository', () => {
  it('记录、倒序读取、计数与清空', async() => {
    await repos.syncConflicts.record('a', [{
      entity: 'list',
      entityId: '1',
      local: 'old',
      remote: 'new',
      winnerHlc: { wall: 2, counter: 0, node: 'b' },
      loserHlc: { wall: 1, counter: 0, node: 'a' },
    }], 100)
    await repos.syncConflicts.record('a', [{
      entity: 'list',
      entityId: '2',
      local: null,
      remote: 'x',
      winnerHlc: { wall: 3, counter: 0, node: 'b' },
      loserHlc: { wall: 2, counter: 0, node: 'a' },
    }], 200)

    const recent = await repos.syncConflicts.recent()
    expect(recent.map(row => row.entity_id)).toEqual(['2', '1'])
    expect(recent[1]?.local_value).toBe('"old"')
    expect(await repos.syncConflicts.count()).toBe(2)
    expect(await repos.syncConflicts.clear()).toBe(2)
  })
})

describe('SyncOplogRepository', () => {  it('按设备分配 seq、增量读取与按确认 seq 删除', async() => {
    const entry = (id: string) => ({
      hlc: `1:0:${id}`,
      entity: 'list',
      entityId: id,
      op: 'set',
      payload: JSON.stringify({ id }),
    })

    expect(await repos.syncOplog.append('d1', [entry('a'), entry('b')])).toEqual([1, 2])
    expect(await repos.syncOplog.append('d1', [entry('c')])).toEqual([3])
    expect(await repos.syncOplog.latestSeq('d1')).toBe(3)
    expect((await repos.syncOplog.listSince('d1', 1)).map(row => row.seq)).toEqual([2, 3])

    expect(await repos.syncOplog.append('d2', [entry('x')])).toEqual([1])
    expect(await repos.syncOplog.latestSeq('d2')).toBe(1)

    expect(await repos.syncOplog.remove('d1', [1, 2])).toBe(2)
    expect(await repos.syncOplog.count('d1')).toBe(1)
  })
})

describe('DislikeRepository', () => {  it('去重添加、覆盖与计数', async() => {
    await repos.dislikes.add(['a\tb', 'a\tb', 'c'])
    expect(await repos.dislikes.count()).toBe(2)
    expect((await repos.dislikes.list()).sort()).toEqual(['a\tb', 'c'])

    await repos.dislikes.replace(['x'])
    expect(await repos.dislikes.list()).toEqual(['x'])
    expect(await repos.dislikes.count()).toBe(1)
  })
})

describe('CacheRepository', () => {
  it('流地址按过期时间返回并清理', async() => {
    await seedTracks()
    await repos.cache.setStream({
      trackId: 't1',
      providerId: 'kw',
      quality: '128k',
      url: 'http://example.com/a.mp3',
      expiresAt: 2000,
    })

    expect(await repos.cache.getStreamUrl('t1', 'kw', '128k', 1000)).toBe('http://example.com/a.mp3')
    expect(await repos.cache.getStreamUrl('t1', 'kw', '128k', 2000)).toBe(null)
    expect(await repos.cache.deleteExpiredStreams(2000)).toBe(1)
  })

  it('流地址支持按歌曲删除、清空与计数', async() => {
    await repos.cache.setStream({ trackId: 't1', providerId: 'kw', quality: '128k', url: 'u1', expiresAt: 1000 })
    await repos.cache.setStream({ trackId: 't2', providerId: 'kw', quality: '128k', url: 'u2', expiresAt: 1000 })
    expect(await repos.cache.countStreams()).toBe(2)

    expect(await repos.cache.removeStreams(['t1'])).toBe(1)
    expect(await repos.cache.countStreams()).toBe(1)

    expect(await repos.cache.clearStreams()).toBe(1)
    expect(await repos.cache.countStreams()).toBe(0)
  })

  it('歌词缓存支持覆盖写入', async() => {
    await seedTracks()
    await repos.cache.setLyric({ trackId: 't1', providerId: 'kw', payload: '[00:00]a', fetchedAt: 100 })
    expect(await repos.cache.getLyric('t1', 'kw')).toEqual({ payload: '[00:00]a', fetchedAt: 100 })

    await repos.cache.setLyric({ trackId: 't1', providerId: 'kw', payload: '[00:00]b', fetchedAt: 200 })
    expect(await repos.cache.getLyric('t1', 'kw')).toEqual({ payload: '[00:00]b', fetchedAt: 200 })
  })

  it('歌词缓存支持按来源删除、清空与计数', async() => {
    await repos.cache.setLyric({ trackId: 't1', providerId: 'raw', payload: 'r1' })
    await repos.cache.setLyric({ trackId: 't1', providerId: 'edited', payload: 'e1' })
    await repos.cache.setLyric({ trackId: 't2', providerId: 'raw', payload: 'r2' })
    expect(await repos.cache.countLyric()).toBe(3)
    expect(await repos.cache.countLyric('raw')).toBe(2)

    expect(await repos.cache.removeLyric(['t1'], 'raw')).toBe(1)
    expect(await repos.cache.countLyric('raw')).toBe(1)
    expect(await repos.cache.removeLyric(['t1'])).toBe(1)
    expect(await repos.cache.countLyric()).toBe(1)

    expect(await repos.cache.clearLyric('raw')).toBe(1)
    expect(await repos.cache.countLyric()).toBe(0)
  })
})
