# 播放核心

## 1. 状态机

```text
idle ──play──> resolving ──url──> loading ──canplay──> playing
                  │                  │                    │
                  │ error            │ error/stall        ├─pause──> paused ──play──> playing
                  ▼                  ▼                    │
                error <──retry/fallback──────────────────┘
                  │
                  └─autoSkip / idle
```

状态只允许通过显式事件迁移；禁止在 `setTimeout` 里直接改状态。

## 2. 模块职责

| 模块 | 职责 | 依赖 |
| --- | --- | --- |
| `Queue` | 有序队列、随机顺序、循环、稍后播放、历史、位置恢复 | 纯数据 |
| `StreamResolver` | 缓存 → Provider 链 → URL 校验 → `StreamResult` | Provider 接口 |
| `AudioGraph` | HTMLAudioElement + Web Audio 节点、EQ/混响/变速/淡入淡出、输出设备 | Web Audio |
| `PlaybackEngine` | 状态机、事件、错误分类、重试、预加载、无缝切换 | 上述三者 |
| `MediaIntegration` | MediaSession、媒体键、托盘/歌词/OpenAPI 只读快照 | Engine 事件 |

## 3. Queue

```ts
interface QueueState {
  items: TrackRef[]
  currentIndex: number
  mode: 'listLoop' | 'singleLoop' | 'random' | 'sequential'
  shuffleOrder: number[]     // 随机模式：洗牌后的索引顺序
  shuffleCursor: number
  playLater: TrackRef[]      // 优先级最高
  history: TrackRef[]
}
```

规则：

- “下一首是谁”只保留一份实现：`Queue.next()`。
- 随机模式使用“洗牌顺序 + 游标”，不是每次 `Math.random()`。
- 上一首在随机模式下按历史回退，不重新洗牌。
- 队列变更（增删/排序）必须发出事件，UI 只订阅事件。

## 4. StreamResolver

```ts
interface StreamRequest {
  requestId: string
  track: TrackRef
  quality: Quality
  signal: AbortSignal
}

interface StreamResult {
  url: string
  providerId: string
  quality: Quality
  expiresAt: number
  fromCache: boolean
}
```

流程：

1. 查 `stream_cache`，命中且未过期直接返回。
2. 按用户源优先级依次请求 Provider；单源超时 3 s。
3. URL 校验：协议、长度、可达性（HEAD，超时 2 s）。
4. 成功写缓存；失败记录健康度并尝试下一源。
5. `signal.aborted` 或 `requestId` 过期时丢弃结果。

## 5. AudioGraph

节点顺序：

```text
AudioElement → MediaElementSource → Gain → EQ(Biquad x10) → Convolver(可选)
             → Panner(可选) → Analyser → Destination / MediaStreamDestination
```

要求：

- 变调使用 `AudioWorklet`，禁止在主线程做重采样。
- 切换输出设备通过 `setSinkId`，失败回退默认设备并提示。
- 淡入淡出 30–80 ms，避免爆音。
- 音量、EQ 变更去抖后应用。

## 6. 事件

```ts
type PlaybackEvent =
  | { type: 'state'; state: PlayerState }
  | { type: 'track'; track: TrackRef | null }
  | { type: 'progress'; positionMs: number; durationMs: number }
  | { type: 'error'; error: AppError }
  | { type: 'preload'; track: TrackRef; ready: boolean }
```

对外快照节流：`progress` 1 Hz；状态/歌曲变化立即推送。

## 7. 错误与重试

| 错误码 | 重试 | 换源 | 自动跳过 | 提示 |
| --- | --- | --- | --- | --- |
| `NETWORK` | 1 次，指数退避 | 是 | 是（若开启） | 网络异常 |
| `TIMEOUT` | 1 次 | 是 | 是 | 请求超时 |
| `CANCELLED` | 否 | 否 | 否 | 无提示（用户切歌/新请求） |
| `NOT_FOUND` | 否 | 是 | 是 | 资源不存在 |
| `UNSUPPORTED` | 否 | 是 | 是 | 格式不支持 |
| `DECODER` | 否 | 是 | 是 | 解码失败 |
| `SOURCE_EXHAUSTED` | 否 | 否 | 停止 | 所有源失败 |
| `PERMISSION` | 否 | 否 | 否 | 无权限 |

## 8. 预加载与无缝播放

- 当前曲剩余 15 s 时开始解析下一曲。
- 预加载 Audio 元素验证 URL 与 `canplay`，缓存结果。
- 无缝：双 Audio 元素交叉淡化；若浏览器不支持平滑切换，至少保证无静音空洞。
- 预加载失败不阻塞当前播放，仅在切歌时重新解析。

## 9. 测试矩阵

| 场景 | 断言 |
| --- | --- |
| play → pause → play | 状态序列正确，无重复播放 |
| 快速切歌 5 次 | 只有最后一次生效，旧请求被丢弃 |
| 单源失败 | 自动换下一源 |
| 所有源失败 | 进入 `error`，不无限重试 |
| 随机模式上一首 | 按历史回退 |
| 播完自动下一首 | 队列/循环模式正确 |
| 恢复播放位置 | 允许误差 ±1 s |
| 输出设备切换失败 | 回退默认设备并提示 |
