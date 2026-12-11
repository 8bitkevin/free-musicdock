# ADR-0013: 统一音源 Provider 契约与注册表

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

现有音源实现按平台复制，搜索、取流、歌词与图片各自为政，缺少统一超时、错误分类与降级入口。需要先固定公共契约，聚合管线才能接入。

## 决策

- 在 `src/domain/sources/provider.ts` 定义 `MusicProvider`：`id`、`name`、`capabilities`，以及 `search`、`resolveStream` 与可选的 `getLyric`/`getPicture`/`getPlaylist`/`getLeaderboard`/`getComments`。
- 所有异步方法必须接收 `AbortSignal`；失败统一抛 `src/domain/error.ts` 的 `AppError`，禁止用 `null` 表达失败。
- 统一曲目模型 `TrackRef`/`TrackCandidate`、`Quality` 与 `StreamResult`，时长使用毫秒；Provider 私有字段放 `meta`。
- 在 `src/domain/sources/registry.ts` 提供 `SourceRegistry`：注册、启停、优先级降序（同优先级稳定）、能力过滤。
- Domain 不直接访问 UI/store、Node 或 DOM；真实 SDK 由 `src/domain/sources/legacy` 适配。

## 后果

- `StreamResolver` 可直接依赖 `resolveStream` 与 `AppError`。
- 新增音源只需实现契约并注册，不改 UI；现有 `musicSdk` 由适配层包装。
- 契约变更属于公共接口变更，需要新 ADR。

## 备选

- 直接复用 `FMD.Music.MusicInfo`：字段与平台耦合，无法表达能力与跨源定位。
- 每个平台单独类型：改动小，但无法统一超时、错误与聚合。
