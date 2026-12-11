/**
 * 播放快照 IPC。
 *
 * 渲染层通过 `winMain_player_snapshot_update` 推送 patch，Main 合并进最近快照；
 * `winMain_player_snapshot_get` 读取当前快照。旧 `player_status` 通道保留用于回滚。
 */

import { mainHandle, mainOn } from '@common/mainIpc'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import type { PlayerSnapshot, PlayerSnapshotPatch } from '@shared/contracts/player'
import { PlayerSnapshotStore } from './playerStore'

export interface PlayerSnapshotIpcOptions {
  store?: PlayerSnapshotStore
  /** 每次 patch 合并后触发，用于同步旧托盘/歌词/OpenAPI 事件流。 */
  onPatch?: (patch: PlayerSnapshotPatch, snapshot: PlayerSnapshot) => void
}

export const registerPlayerSnapshotIpc = (options: PlayerSnapshotIpcOptions = {}): PlayerSnapshotStore => {
  const store = options.store ?? new PlayerSnapshotStore()

  mainOn<PlayerSnapshotPatch>(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_update, ({ params }) => {
    const snapshot = store.update(params)
    options.onPatch?.(params, snapshot)
  })

  mainHandle<undefined, PlayerSnapshot>(WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_get, async() => store.get())

  return store
}
