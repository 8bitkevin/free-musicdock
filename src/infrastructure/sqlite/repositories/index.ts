import type { SqliteKysely } from '../kysely'
import { TrackRepository } from './track'
import { PlaylistRepository } from './playlist'
import { HistoryRepository } from './history'
import { CacheRepository } from './cache'
import { DislikeRepository } from './dislike'
import { MusicOtherSourceRepository } from './musicOtherSource'
import { DownloadRepository } from './download'
import { SyncOplogRepository } from './syncOplog'
import { SyncConflictRepository } from './syncConflict'

export * from './track'
export * from './playlist'
export * from './history'
export * from './cache'
export * from './dislike'
export * from './musicOtherSource'
export * from './download'
export * from './syncOplog'
export * from './syncConflict'

export interface Repositories {
  tracks: TrackRepository
  playlists: PlaylistRepository
  history: HistoryRepository
  cache: CacheRepository
  dislikes: DislikeRepository
  musicOtherSources: MusicOtherSourceRepository
  downloads: DownloadRepository
  syncOplog: SyncOplogRepository
  syncConflicts: SyncConflictRepository
}

export const createRepositories = (db: SqliteKysely): Repositories => {
  return {
    tracks: new TrackRepository(db),
    playlists: new PlaylistRepository(db),
    history: new HistoryRepository(db),
    cache: new CacheRepository(db),
    dislikes: new DislikeRepository(db),
    musicOtherSources: new MusicOtherSourceRepository(db),
    downloads: new DownloadRepository(db),
    syncOplog: new SyncOplogRepository(db),
    syncConflicts: new SyncConflictRepository(db),
  }
}
