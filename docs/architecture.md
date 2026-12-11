# 目标架构

## 1. 原则

1. **边界优先**：先定进程边界、模块边界、数据所有权，再写代码。
2. **契约优先**：IPC、Provider、同步协议都用 schema 定义并在运行时校验。
3. **单一事实源**：播放状态只在渲染进程的 PlaybackEngine；设置在数据库；列表在数据库；主进程只保留只读快照用于系统集成。
4. **可测试**：Domain 层不依赖 Vue、Electron、DOM、文件系统。
5. **分层落地**：新增代码必须落在对应分层，跨层调用通过接口或 IPC 契约。

## 2. 分层

```text
┌──────────────────────── Presentation ────────────────────────┐
│ views / components / composables / Pinia stores               │
│ 只做展示、交互、动画；不直接访问文件/数据库/网络              │
├──────────────────────── Application ─────────────────────────┤
│ use cases: SearchMusic / ResolveStream / PlayQueue / SyncNow  │
│ 编排 Domain 与 Infrastructure，处理重试、超时、取消           │
├──────────────────────── Domain ──────────────────────────────┤
│ PlaybackEngine · Queue · SourceRegistry · Reconciliation      │
│ Library · Lyrics · SyncEngine · SettingsSchema                │
│ 纯 TypeScript，不 import vue/electron/DOM/Node                │
├──────────────────────── Infrastructure ──────────────────────┤
│ IPC contracts · HTTP · SQLite repositories · FS · OS          │
│ PluginHost · Logger · Updater                                 │
└──────────────────────────────────────────────────────────────┘
```

**依赖方向只能从上到下。** 反向依赖通过接口注入（例如 Domain 定义 `TrackRepository` 接口，Infrastructure 提供实现）。

## 3. 进程职责

| 进程 | 职责 | 明确不做 |
| --- | --- | --- |
| Main | 生命周期、窗口/托盘/热键/协议、单实例、代理、自动更新、系统媒体集成、OpenAPI 鉴权、插件宿主管理 | 不解析歌曲、不维护播放队列、不执行音源脚本 |
| Renderer（主窗口） | UI、交互、PlaybackEngine（Web Audio 必须在此）、歌词渲染、Pinia | 不直接读写文件/数据库、不直接出网（音频流除外） |
| Renderer（歌词窗口） | 歌词渲染、桌面歌词交互 | 不重复初始化完整应用；只消费状态快照 |
| Utility Process | 数据库、下载、同步、插件宿主（或独立沙箱窗口） | 不持有 UI 状态 |
| Worker（渲染） | 大列表计算、歌词解析、图片解码 | 不做需要 DOM/音频的操作 |

## 4. 目标目录

```text
src/
  main/
    bootstrap/        # 启动阶段、单例、协议、代理
    windows/          # main / lyric / plugin-host
    services/         # tray, hotkey, updater, media, open-api
    ipc/              # 契约注册与 handler
  preload/            # 只暴露窄 API
  shared/             # contracts, types, constants, utils
  renderer/
    app/              # 入口、路由、插件、全局样式
    features/         # search / playlist / player / lyrics / settings
    components/       # 通用 UI（含 glass 组件）
    stores/           # Pinia
  domain/             # 纯 TS 领域层
    playback/ sources/ library/ sync/ lyrics/
  infrastructure/     # http, sqlite, fs, os, plugin-runtime
  utility/            # utilityProcess 入口：db / download / sync
  lyric/              # 歌词窗口独立入口
tests/
  unit/ e2e/ fixtures/
```

目录按分层组织，新增代码必须落在对应分层；跨层访问通过接口或 IPC 契约完成。

## 5. 关键模块归属

| 职责 | 位置 | 说明 |
| --- | --- | --- |
| 组合根 | `src/main/bootstrap` | 启动顺序、单例与依赖注入 |
| 渲染状态 | `src/renderer/stores` | Pinia 分域 store |
| 播放核心 | `src/domain/playback` | PlaybackEngine、Queue、Preloader |
| 音源 | `src/domain/sources` | Provider 契约与 SourceRegistry，SDK 由适配器实现 |
| 数据 | `src/infrastructure/sqlite` | Kysely 仓储、版本化迁移与备份 |
| IPC | `src/shared/contracts` | 类型化 channel 与 Zod schema |
| 网络 | `src/infrastructure/http` | 统一超时、代理与错误码 |
| 窗口与系统集成 | `src/main/windows`、`src/main/services` | 窗口、托盘、热键、协议、更新 |

## 6. 状态所有权

| 状态 | 唯一来源 | 其他进程 |
| --- | --- | --- |
| 播放状态/进度/队列 | 渲染进程 PlaybackEngine | Main 只缓存最近快照 |
| 设置 | SQLite `setting` 表 | 渲染层读取快照，写入走 IPC |
| 歌单/收藏/历史 | SQLite | Main 不持有业务副本 |
| 窗口位置/尺寸 | Main | 渲染层按需读取 |
| 歌词当前行 | PlaybackEngine 计算 | 歌词窗口消费快照 |

**禁止**再出现“主进程一份、主窗口一份、歌词窗口一份”的可写状态副本。

## 7. 错误分类

统一错误类型，禁止用字符串比较错误信息：

```ts
type AppErrorCode =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'NOT_FOUND'
  | 'UNSUPPORTED'
  | 'DECODER'
  | 'SOURCE_EXHAUSTED'
  | 'PERMISSION'
  | 'INVALID_INPUT'
  | 'INTERNAL'
```

每个错误必须带 `code`、`message`、可选 `cause` 与 `retryable`。重试与换源策略只依赖 `code`，不依赖文案。

## 8. 组合根

Main 保留唯一的组合根（bootstrap），按顺序初始化：

```text
env → paths → logger → settings → database → windows → services → ipc → app_ready
```

每一步失败必须：

1. 记录结构化错误；
2. 进入可恢复的降级状态（例如数据库失败进入只读模式）；
3. 向上层暴露明确状态，而不是静默跳过。

## 9. 约束执行

用 ESLint `no-restricted-imports` 强制 Domain 纯净：

```js
{
  files: ['src/domain/**/*.ts'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        { group: ['vue', 'vue-router', 'electron', 'node:*', '@renderer/*', '@main/*'] },
      ],
    }],
  },
}
```

该规则已在 CI 中执行。
