# 多音源 Provider

## 1. 目标

把当前 88 个文件、按平台复制的抓包代码，收敛为统一契约、可观测、可降级的 Provider 体系。

## 2. 契约

```ts
export type Capability =
  | 'search'
  | 'stream'
  | 'lyric'
  | 'picture'
  | 'playlist'
  | 'leaderboard'
  | 'comments'

export interface MusicProvider {
  readonly id: string
  readonly name: string
  readonly capabilities: ReadonlySet<Capability>
  search(query: SearchQuery, signal: AbortSignal): Promise<TrackCandidate[]>
  resolveStream(track: TrackRef, quality: Quality, signal: AbortSignal): Promise<StreamResult>
  getLyric?(track: TrackRef, signal: AbortSignal): Promise<LyricPayload>
  getPicture?(track: TrackRef, signal: AbortSignal): Promise<string>
  getPlaylist?(id: string, signal: AbortSignal): Promise<PlaylistPayload>
  getLeaderboard?(id: string, signal: AbortSignal): Promise<TrackCandidate[]>
}
```

要求：

- 所有方法必须接受 `AbortSignal`。
- 失败抛 `AppError`，禁止返回 `null` 表示失败。
- Provider 不直接访问 UI/store；只做协议转换。

## 3. 聚合管线

```text
Fan-out → Normalize → Match/Merge → Resolve → Health/Cache
```

### 3.1 Fan-out

- 只请求用户启用且具备能力的源。
- 单源超时 3 s；总预算 5 s。
- 部分成功即返回，失败源记录健康度。
- 并发上限可配置（默认 6）。

### 3.2 Normalize

- Unicode NFKC。
- 简繁统一（映射表放在 `domain/sources/normalize`）。
- 去版本标签：`Live`、`Remix`、`伴奏`、`Instrumental`、`Cover` 等。
- 歌手拆分与排序（`、/&/;/；/|`）。
- 时长统一为毫秒。

### 3.3 Match / Merge

优先级：

1. ISRC 相同。
2. 标题完全一致 + 歌手集合一致 + 时长差 ≤ 3 s。
3. 标题一致 + 歌手包含 + 专辑一致 + 时长差 ≤ 3 s。
4. 标题一致 + 时长差 ≤ 5 s。

输出置信度：

| 条件 | 置信度 |
| --- | --- |
| ISRC 一致 | 1.0 |
| 标题/歌手/时长全等 | 0.95 |
| 标题/歌手一致，专辑不同 | 0.85 |
| 标题一致，歌手部分匹配 | 0.7 |
| 仅标题/时长匹配 | 0.5 |

低置信度（< 0.7）不自动换源，交给用户确认。

### 3.4 Resolve

```text
cache → 首选源 → 同曲其他源 → 标记健康度
```

本地取流服务自动解析要求标题与歌手匹配；同名但不同歌手的版本只出现在手动「换源」弹窗中，由用户确认后再播放，避免自动播到翻唱或 DJ 版。

- 缓存键：`track_id + provider_id + quality`。
- URL 校验：协议、长度、HEAD 可达性。
- 过期 URL 自动重解析。

### 3.5 Health

每个源记录：

- 搜索成功率、解析成功率；
- P95 延迟；
- 连续失败次数；
- 最近错误码分布。

连续失败 3 次进入熔断 5 分钟；UI 显示“该源暂时不可用”，不是静默跳过。

## 4. SDK 适配层

平台 SDK 通过适配器接入统一契约：

```ts
class LegacyProvider implements MusicProvider {
  constructor(private readonly legacy: LegacySdkModule) {}
  async search(query: SearchQuery, signal: AbortSignal) {
    return withTimeout(signal, 3000, () => this.legacy.musicSearch.search(...))
  }
}
```

收益：在不重写抓包代码的前提下获得统一超时、错误码、健康度与并发控制；后续可按平台替换为原生 Provider。

## 5. 插件 manifest

```json
{
  "id": "com.example.source",
  "name": "Example Source",
  "version": "1.0.0",
  "apiVersion": 1,
  "permissions": {
    "network": ["api.example.com", "*.examplecdn.com"],
    "actions": ["musicUrl", "lyric", "pic"]
  },
  "entry": "index.js",
  "sha256": "..."
}
```

规则：

- 未声明域名不可请求。
- 请求方法、响应大小、超时、并发受限。
- 安装时展示权限；支持禁用、更新、回滚。
- 校验和不匹配拒绝加载。

## 6. 契约测试

每个 Provider 必须有 fixtures：

```text
tests/fixtures/providers/<id>/
  search.json
  stream.json
  lyric.json
  error-timeout.json
```

测试断言：

- 搜索字段完整（id/name/singer/interval/source）。
- 解析失败返回明确错误码。
- 超时/取消能终止。
- 不依赖真实外网。

## 7. 接入步骤

1. 定义 `MusicProvider` 与 `SourceRegistry`。
2. 六个平台各接一层 SDK 适配器。
3. 搜索页使用 `SourceRegistry`。
4. 增加健康度、熔断、缓存。
5. 逐平台实现原生 `search` / `resolveStream`，替换适配器。
6. 增加插件 manifest 与权限。
7. 契约测试进入 CI。

## 8. 验收

- 六源全部经统一接口。
- 单源超时不影响整体搜索结果。
- 换源成功率 > 95%（源可用前提下）。
- 每次解析都有健康度记录。
- 新增一个源只需实现接口 + fixtures，不改 UI。
