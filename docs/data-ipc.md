# 数据层与 IPC 契约

## 1. SQLite schema v3

目标：规范化业务字段，去除 `meta` JSON 依赖；所有时间戳为毫秒整数。

SQL 常量在 `src/infrastructure/sqlite/schema.ts`，打开库/PRAGMA/建表/完整性校验在 `src/infrastructure/sqlite/database.ts`；启动时由主进程打开数据库、校验完整性并执行迁移。

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;

CREATE TABLE track (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist_key TEXT NOT NULL,
  album TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  isrc TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_track_artist ON track(artist_key);
CREATE INDEX idx_track_title ON track(title);

CREATE TABLE track_source (
  track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  provider_track_id TEXT NOT NULL,
  quality_mask INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (track_id, provider_id)
);

CREATE TABLE playlist (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,              -- default / love / temp / user / download
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE playlist_item (
  playlist_id TEXT NOT NULL REFERENCES playlist(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX idx_playlist_item_order ON playlist_item(playlist_id, position);

CREATE TABLE play_history (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES track(id) ON DELETE CASCADE,
  played_at INTEGER NOT NULL,
  source_provider TEXT
);

CREATE TABLE stream_cache (
  track_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  quality TEXT NOT NULL,
  url TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (track_id, provider_id, quality)
);
CREATE INDEX idx_stream_cache_expiry ON stream_cache(expires_at);

CREATE TABLE lyric_cache (
  track_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (track_id, provider_id)
);

CREATE TABLE download (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  status TEXT NOT NULL,
  file_path TEXT,
  quality TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE setting (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  hlc TEXT
);

CREATE TABLE sync_oplog (
  device_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  hlc TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (device_id, seq)
);
```

## 2. 版本与迁移

`src/infrastructure/sqlite/migrate.ts` 提供 `MIGRATIONS`、`runMigrations`、`createBackup` / `restoreBackup`；每个迁移在独立事务中执行并写入 `PRAGMA user_version`，迁移前检查点并备份，失败由调用方恢复备份；`openReadonlySqliteDatabase` 用于只读诊断。

`src/infrastructure/sqlite/repositories/**` 提供 track/playlist/history/cache 查询，全部使用 Kysely 参数绑定。

- 迁移文件：`src/infrastructure/sqlite/migrations/001_init.sql`、`002_*.sql`。
- 每个迁移在事务中执行，失败回滚。
- 启动顺序：打开库 → 校验完整性 → 备份 → 迁移 → 校验 schema → 正常启动。
- 迁移前备份到 `free-musicdock.db.bak.<timestamp>`，失败时恢复并进入只读模式。
- 迁移必须幂等：重复执行不改变结果。
- 版本同时记录在 `PRAGMA user_version` 与 `setting` 表，二者不一致视为损坏。

## 3. 设置

实现：`src/infrastructure/sqlite/settings.ts` 提供递归 JSON Zod schema、`SqliteSettingsStore`（事务 upsert、200ms 去抖、`flush`、`remove`）与 `importMissingSettings`。启动读取 SQLite，修改去抖写 SQLite；设置表不可用时进入只读提示。

- 使用 Zod 定义 `SettingsSchema`，逐 key 默认值与迁移函数。
- 写入：内存合并 → 去抖 200 ms → 事务写入 → 更新内存快照。
- 禁止同步写主线程；退出前 flush。
- 设置读取走内存快照，修改通过 IPC 提交。
- 敏感设置（代理密码、同步密钥）单独存储并加密。

## 4. 缓存

| 缓存 | 键 | TTL | 容量 |
| --- | --- | --- | --- |
| stream_cache | track+provider+quality | 10 分钟 | 按条数 5000 或 50 MB |
| lyric_cache | track+provider | 30 天 | 按条数 5000 |
| 封面 | track+size | 7 天 | 200 MB |

清理任务：启动后延迟执行 + 每日一次；先删过期，再按 LRU 删到容量上限。

## 5. IPC 契约

### 5.1 原则

- 新 channel 名称：`domain:action`，例如 `player:getSnapshot`、`settings:update`；存量 channel 仍为 `${module}_${action}`，由 `src/shared/contracts/ipc.ts` 统一登记。
- 每个 channel 注册时绑定 Zod schema；尚未明确的 payload 先以 `z.unknown()` 放行，后续逐步收紧。
- Main 侧 `safeParse` 失败即拒绝并记录错误。
- 校验发送方：只接受应用自身的 `file://` 页面或开发服务器页面。
- preload 不暴露 `send(anyChannel)`：channel 参数类型为 `IpcChannel` 联合类型，运行时再做白名单校验。
- 高频进度用节流快照（1 Hz + 状态变化立即推送）。

### 5.2 示例

```ts
// shared/contracts/player.ts
import { z } from 'zod'

export const PlaybackCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play') }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('seek'), positionMs: z.number().min(0) }),
  z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('previous') }),
])

export const PlayerSnapshot = z.object({
  status: z.enum(['idle', 'resolving', 'loading', 'playing', 'paused', 'stalled', 'error']),
  trackId: z.string().nullable(),
  positionMs: z.number(),
  durationMs: z.number(),
  playbackRate: z.number(),
  updatedAt: z.number(),
})

export type PlaybackCommand = z.infer<typeof PlaybackCommand>
export type PlayerSnapshot = z.infer<typeof PlayerSnapshot>
```

### 5.3 preload 窄 API

```ts
contextBridge.exposeInMainWorld('desktop', {
  player: {
    getSnapshot: () => ipcRenderer.invoke('player:getSnapshot'),
    onSnapshot: (cb: (s: PlayerSnapshot) => void) => {
      const listener = (_: unknown, s: PlayerSnapshot) => cb(s)
      ipcRenderer.on('player:snapshot', listener)
      return () => ipcRenderer.off('player:snapshot', listener)
    },
    command: (cmd: PlaybackCommand) => ipcRenderer.invoke('player:command', cmd),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch: unknown) => ipcRenderer.invoke('settings:update', patch),
  },
})
```

## 6. 错误返回

统一返回（当前实现，见 `src/shared/contracts/ipc.ts`）：

```ts
type IpcResult<T> =
  | { __fmdIpc: true; ok: true; value: T }
  | { __fmdIpc: true; ok: false; error: string }
```

`__fmdIpc` 标记用于把 IPC 信封与业务数据区分开，preload 解包后渲染层仍拿到原始值。
目标态再补充 `code` / `retryable` 等错误分类字段。

禁止抛出未序列化异常跨进程；Main handler 必须捕获并转换。
