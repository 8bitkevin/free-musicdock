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
import { setRepositoriesForTesting } from '@main/worker/dbService/v3'
import * as musicUrl from '@main/worker/dbService/modules/music_url'
import * as lyric from '@main/worker/dbService/modules/lyric'
import * as dislike from '@main/worker/dbService/modules/dislike_list'
import * as musicOtherSource from '@main/worker/dbService/modules/music_other_source'
import * as download from '@main/worker/dbService/modules/download'
import * as list from '@main/worker/dbService/modules/list'
import { SPLIT_CHAR } from '@common/constants'

let root: string
let opened: OpenedSqliteDatabase | null = null
let kysely: SqliteKysely | null = null
let repos: Repositories

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'fmd-worker-db-'))
  opened = openSqliteDatabase({ filePath: path.join(root, 'free-musicdock.db') })
  kysely = createKysely(opened.db)
  repos = createRepositories(kysely)
  setRepositoriesForTesting(repos)
})

afterEach(async() => {
  setRepositoriesForTesting(null)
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

describe('worker v3 music_url', () => {
  it('保存、读取、删除与计数走 stream_cache', async() => {
    await musicUrl.musicUrlSave([{ id: 'm1', url: 'http://example.com/a.mp3' }])
    expect(await musicUrl.getMusicUrl('m1')).toBe('http://example.com/a.mp3')
    expect(await musicUrl.musicUrlCount()).toBe(1)

    await musicUrl.musicUrlRemove(['m1'])
    expect(await musicUrl.getMusicUrl('m1')).toBe(null)
    expect(await musicUrl.musicUrlCount()).toBe(0)
  })
})

describe('worker v3 lyric', () => {
  it('区分原始与已编辑歌词并支持按来源删除', async() => {
    await lyric.rawLyricAdd('m1', { lyric: '[00:00]raw' })
    await lyric.editedLyricAdd('m1', { lyric: '[00:00]edited', tlyric: '[00:00]translated' })

    const player = await lyric.getPlayerLyric('m1')
    expect(player.lyric).toBe('[00:00]edited')
    expect(player.rawlrcInfo.lyric).toBe('[00:00]raw')
    expect(await lyric.rawLyricCount()).toBe(1)
    expect(await lyric.editedLyricCount()).toBe(1)

    await lyric.rawLyricRemove(['m1'])
    expect(await lyric.rawLyricCount()).toBe(0)
    expect(await lyric.editedLyricCount()).toBe(1)
    expect((await lyric.getPlayerLyric('m1')).lyric).toBe('[00:00]edited')

    await lyric.editedLyricClear()
    expect(await lyric.editedLyricCount()).toBe(0)
  })
})

describe('worker v3 dislike_list', () => {
  it('添加、读取与覆盖不喜欢规则', async() => {
    await dislike.dislikeInfoAdd([{ name: 'Song', singer: 'Artist' }])
    const info = await dislike.getDislikeListInfo()
    const expected = `song${SPLIT_CHAR.DISLIKE_NAME}artist`
    expect(info.names.has(expected)).toBe(true)

    await dislike.dislikeInfoOverwrite('')
    expect((await dislike.getDislikeListInfo()).rules).toBe('')
  })
})

describe('worker v3 music_other_source', () => {
  it('保存、读取、删除与计数', async() => {
    await musicOtherSource.musicInfoOtherSourceAdd('base', [{
      id: 'alt',
      name: 'Alt',
      singer: 'Singer',
      source: 'kw',
      interval: '03:00',
      meta: { albumName: 'Album' },
    } as FMD.Music.MusicInfoOnline])

    const list = await musicOtherSource.getMusicInfoOtherSource('base')
    expect(list.map(item => item.id)).toEqual(['alt'])
    expect(await musicOtherSource.musicInfoOtherSourceCount()).toBe(1)

    await musicOtherSource.musicInfoOtherSourceRemove(['base'])
    expect(await musicOtherSource.getMusicInfoOtherSource('base')).toEqual([])
  })
})

describe('worker v3 download', () => {  it('保存、更新、删除与清空下载任务', async() => {
    await download.downloadInfoClear()
    const task = {
      id: 'd1',
      isComplate: false,
      status: 'runing',
      statusText: 'Downloading',
      downloaded: 10,
      total: 100,
      progress: 10,
      speed: '',
      writeQueue: 0,
      metadata: {
        musicInfo: { id: 'd1', name: 'Song', singer: 'Singer', source: 'kw', interval: '03:00', meta: {} },
        url: 'http://example.com/d1.mp3',
        quality: '320k',
        ext: 'mp3',
        fileName: 'd1.mp3',
        filePath: '',
      },
    } as unknown as FMD.Download.ListItem

    await download.downloadInfoSave([task], 'bottom')
    expect((await download.getDownloadList()).map(item => item.id)).toEqual(['d1'])

    task.progress = 50
    task.downloaded = 50
    await download.downloadInfoUpdate([task])
    expect((await download.getDownloadList())[0]?.progress).toBe(50)

    await download.downloadInfoRemove(['d1'])
    expect(await download.getDownloadList()).toEqual([])

    await download.downloadInfoSave([task], 'bottom')
    await download.downloadInfoClear()
    expect(await download.getDownloadList()).toEqual([])
  })
})

describe('worker v3 list', () => {
  it('用户列表与歌曲增删移动持久化', async() => {
    await list.removeUserLists(['u-test'])
    await list.createUserLists(0, [{ id: 'u-test', name: 'Test' } as FMD.List.UserListInfo])
    expect((await list.getAllUserList()).map(item => item.id)).toContain('u-test')

    const musicInfo = {
      id: 's1',
      name: 'Song',
      singer: 'Singer',
      source: 'kw',
      interval: '03:00',
      meta: { albumName: 'Album' },
    } as unknown as FMD.Music.MusicInfo

    await list.musicsAdd('u-test', [musicInfo], 'bottom')
    expect((await list.getListMusics('u-test')).map(item => item.id)).toEqual(['s1'])
    expect(await list.checkListExistMusic('u-test', 's1')).toBe(true)
    expect(await list.getMusicExistListIds('s1')).toEqual(['u-test'])

    await list.musicsPositionUpdate('u-test', 0, ['s1'])
    expect((await list.getListMusics('u-test')).map(item => item.id)).toEqual(['s1'])

    await list.musicsRemove('u-test', ['s1'])
    expect(await list.getListMusics('u-test')).toEqual([])

    await list.removeUserLists(['u-test'])
    expect((await list.getAllUserList()).map(item => item.id)).not.toContain('u-test')
  })
})
