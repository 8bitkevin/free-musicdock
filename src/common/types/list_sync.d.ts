declare namespace FMD {

  namespace Sync {
    namespace List {
      interface ListInfo {
        lastSyncDate?: number
        snapshotKey: string
      }

      type ActionList = FMD.Sync.SyncAction<'list_data_overwrite', FMD.List.ListActionDataOverwrite>
      | SyncAction<'list_create', FMD.List.ListActionAdd>
      | SyncAction<'list_remove', FMD.List.ListActionRemove>
      | SyncAction<'list_update', FMD.List.ListActionUpdate>
      | SyncAction<'list_update_position', FMD.List.ListActionUpdatePosition>
      | SyncAction<'list_music_add', FMD.List.ListActionMusicAdd>
      | SyncAction<'list_music_move', FMD.List.ListActionMusicMove>
      | SyncAction<'list_music_remove', FMD.List.ListActionMusicRemove>
      | SyncAction<'list_music_update', FMD.List.ListActionMusicUpdate>
      | SyncAction<'list_music_update_position', FMD.List.ListActionMusicUpdatePosition>
      | SyncAction<'list_music_overwrite', FMD.List.ListActionMusicOverwrite>
      | SyncAction<'list_music_clear', FMD.List.ListActionMusicClear>

      type ListData = Omit<FMD.List.ListDataFull, 'tempList'>
      type SyncMode = 'merge_local_remote'
      | 'merge_remote_local'
      | 'overwrite_local_remote'
      | 'overwrite_remote_local'
      | 'overwrite_local_remote_full'
      | 'overwrite_remote_local_full'
      // | 'none'
      | 'cancel'
    }
  }
}
