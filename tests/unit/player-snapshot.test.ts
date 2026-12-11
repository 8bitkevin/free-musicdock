import { describe, expect, it } from 'vitest'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '../../src/common/ipcNames'
import { PlayerSnapshotStore } from '../../src/main/ipc/playerStore'
import { isKnownIpcChannel, parseIpcPayload } from '../../src/shared/contracts/ipc'
import {
  createPlayerSnapshot,
  playerSnapshotPatchSchema,
  playerSnapshotSchema,
} from '../../src/shared/contracts/player'

describe('PlayerSnapshot 契约', () => {
  it('默认快照通过完整 schema', () => {
    expect(playerSnapshotSchema.safeParse(createPlayerSnapshot()).success).toBe(true)
  })

  it('局部 patch 接受常见字段并拒绝非法值', () => {
    const parsed = playerSnapshotPatchSchema.safeParse({
      status: 'playing',
      progress: 12.5,
      duration: 180,
      volume: 80,
      collect: true,
    })
    expect(parsed.success).toBe(true)

    expect(playerSnapshotPatchSchema.safeParse({ status: 'unknown' }).success).toBe(false)
    expect(playerSnapshotPatchSchema.safeParse({ volume: 101 }).success).toBe(false)
    expect(playerSnapshotPatchSchema.safeParse({ progress: -1 }).success).toBe(false)
    expect(playerSnapshotPatchSchema.safeParse({ playbackRate: 0 }).success).toBe(false)
  })

  it('IPC 白名单接受快照 channel 并校验 payload', () => {
    expect(isKnownIpcChannel(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_update)).toBe(true)
    expect(isKnownIpcChannel(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_get)).toBe(true)

    const accepted = parseIpcPayload(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_update, {
      progress: 3,
      updatedAt: 999,
    })
    expect(accepted).toEqual({ ok: true, value: { progress: 3 } })

    const rejected = parseIpcPayload(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_update, {
      status: 'unknown',
    })
    expect(rejected.ok).toBe(false)
  })
})

describe('PlayerSnapshotStore', () => {
  it('合并 patch 且只保留最近一份快照', () => {
    const store = new PlayerSnapshotStore({ name: 'song', volume: 60 })

    const first = store.update({ status: 'playing', progress: 10 }, 1000)
    expect(first).toMatchObject({ name: 'song', volume: 60, status: 'playing', progress: 10, updatedAt: 1000 })

    const second = store.update({ progress: 11 }, 2000)
    expect(second).toMatchObject({ name: 'song', progress: 11, updatedAt: 2000 })
    expect(store.get()).toEqual(second)
  })

  it('get 返回副本，外部修改不影响缓存', () => {
    const store = new PlayerSnapshotStore({ name: 'song' })
    const snapshot = store.get()
    snapshot.name = 'changed'
    expect(store.get().name).toBe('song')
  })

  it('忽略显式 undefined，不覆盖已有值', () => {
    const store = new PlayerSnapshotStore({ name: 'song', progress: 5 })
    store.update({ name: 'next', progress: undefined })
    expect(store.get()).toMatchObject({ name: 'next', progress: 5 })
  })

  it('订阅者收到合并后的最新快照，可取消订阅', () => {
    const store = new PlayerSnapshotStore()
    const received: number[] = []
    const unsubscribe = store.subscribe(snapshot => received.push(snapshot.progress))

    store.update({ progress: 1 })
    store.update({ progress: 2 })
    unsubscribe()
    store.update({ progress: 3 })

    expect(received).toEqual([1, 2])
  })

  it('reset 回到默认值并更新 updatedAt', () => {
    const store = new PlayerSnapshotStore({ name: 'song', status: 'playing' })
    const snapshot = store.reset(5000)

    expect(snapshot).toMatchObject({ name: '', status: 'stoped', updatedAt: 5000 })
  })
})
