# 开放 API

Free MusicDock 提供仅监听本机的 HTTP 开放 API，用于让本地脚本、直播工具或硬件控制当前播放。启用入口在「设置 → 开放 API」。

## 1. 启用与地址

| 项 | 默认值 | 说明 |
| --- | --- | --- |
| `openAPI.enable` | `false` | 开启后启动 HTTP 服务 |
| `openAPI.port` | `23330` | 端口修改后自动重启服务 |
| `openAPI.bindLan` | `false` | 开启后额外监听局域网地址 |
| `openAPI.token` | 自动生成 | 控制 token（read + control） |
| `openAPI.readToken` | 自动生成 | 只读 token（read） |

本机默认地址：`http://127.0.0.1:23330`。

> 开启「允许局域网访问」会把服务暴露到当前局域网。仅在可信网络使用，并避免把 token 写入公开脚本或截图。

## 2. 鉴权

请求需携带控制 token 或只读 token，二选一：

```http
Authorization: Bearer <token>
```

也支持查询参数 `?token=<token>` 或 `?access_token=<token>`，但不推荐，因为 URL 可能进入日志。

| token | scope | 可访问 |
| --- | --- | --- |
| 控制 token | `read` + `control` | 所有读取与控制接口 |
| 只读 token | `read` | `/status`、`/lyric`、`/lyric-all`、`/subscribe-player-status` |

token 可在设置页复制；点击「重新生成 token」后旧 token 立即失效。

## 3. 路径与前缀

规范路径为 `/v1/*`。为兼容早期脚本，不带前缀的根路径（如 `/status`）仍然可用，行为完全一致。

## 4. 通用约束

| 项 | 规则 |
| --- | --- |
| CORS | 仅允许 `http://localhost[:port]`、`https://localhost[:port]`、`http://127.0.0.1[:port]`、`https://127.0.0.1[:port]` 的 Origin |
| 限流 | 每个来源 IP 每分钟 120 次；超限返回 `429` 与 `Retry-After` |
| Preflight | `OPTIONS` 返回 `204` |
| 请求体 | 最大 64 KiB，JSON 对象 |
| 控制方法 | 控制接口只接受 `POST`；读取接口只接受 `GET` |
| 幂等 | 控制接口可传 `requestId`；5 分钟内重复请求返回 `200 { "ok": true, "duplicate": true }` |
| 连接超时 | 4 秒 |

`requestId` 可放在 JSON body 或查询参数中。

## 5. 读取接口

### 5.1 `GET /v1/status`

返回当前播放器状态。默认字段：`status,name,singer,albumName,lyricLineText,duration,progress,playbackRate`。

可选 `filter` 用逗号指定字段，例如：

```bash
curl -H "Authorization: Bearer $READ_TOKEN" \
  "http://127.0.0.1:23330/v1/status?filter=status,name,singer,progress,duration"
```

可用字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | string | `playing` / `paused` / `error` / `stoped` |
| `name` | string | 歌曲名 |
| `singer` | string | 歌手 |
| `albumName` | string | 专辑名 |
| `picUrl` | string | 封面地址 |
| `progress` | number | 当前进度（秒） |
| `duration` | number | 总时长（秒） |
| `playbackRate` | number | 播放速率 |
| `lyricLineText` | string | 当前歌词行 |
| `lyricLineAllText` | string | 当前歌词（含翻译） |
| `lyric` | string | 原始歌词 |
| `tlyric` | string | 翻译歌词 |
| `rlyric` | string | 罗马音歌词 |
| `fmdlyric` | string | 逐字歌词 |
| `collect` | boolean | 是否已收藏 |
| `volume` | number | 音量 0–100 |
| `mute` | boolean | 是否静音 |

示例响应：

```json
{
  "status": "playing",
  "name": "Song",
  "singer": "Artist",
  "progress": 42.5,
  "duration": 210
}
```

### 5.2 `GET /v1/lyric`

返回当前歌词纯文本（`text/plain`）。

### 5.3 `GET /v1/lyric-all`

```json
{
  "lyric": "",
  "tlyric": "",
  "rlyric": "",
  "fmdlyric": ""
}
```

### 5.4 `GET /v1/subscribe-player-status`

Server-Sent Events 长连接，订阅播放器状态变化。可选 `filter` 同 `/status`。

```text
event: status
data: "playing"

event: progress
data: 43.2
```

断开连接即取消订阅。

## 6. 控制接口（POST）

| 路径 | Body | 说明 |
| --- | --- | --- |
| `/v1/play` | 无 | 播放 |
| `/v1/pause` | 无 | 暂停 |
| `/v1/skip-next` | 无 | 下一首 |
| `/v1/skip-prev` | 无 | 上一首 |
| `/v1/collect` | 无 | 收藏当前歌曲 |
| `/v1/uncollect` | 无 | 取消收藏 |
| `/v1/seek` | `{ "offset": 30 }` | 跳转到秒数，需 `0 ≤ offset ≤ duration` |
| `/v1/volume` | `{ "volume": 70 }` | 设置音量，需 `0 ≤ volume ≤ 100` |
| `/v1/mute` | `{ "mute": true }` | 设置静音 |

`seek`、`volume`、`mute` 的参数也可放在查询字符串中。

成功响应：

```json
{ "ok": true }
```

示例：

```bash
curl -X POST -H "Authorization: Bearer $CONTROL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"volume":70,"requestId":"vol-70"}' \
  http://127.0.0.1:23330/v1/volume
```

## 7. 错误码

| HTTP | 响应 | 触发条件 |
| --- | --- | --- |
| `400` | `{ "error": "Invalid offset" }` | 参数缺失或越界 |
| `400` | `{ "error": "Payload too large" }` | 请求体超过 64 KiB |
| `401` | `{ "error": "Unauthorized" }` | 缺少或 token 无效 |
| `403` | `{ "error": "Forbidden" }` | token scope 不足 |
| `403` | `{ "error": "Origin not allowed" }` | CORS Origin 不在白名单 |
| `404` | `{ "error": "Not found" }` | 路径不存在 |
| `405` | `{ "error": "Method not allowed" }` | 方法不匹配 |
| `429` | `{ "error": "Too many requests" }` | 超过每分钟 120 次 |
| `500` | `{ "error": "Internal error" }` | 未预期异常 |

`405` 响应会带 `Allow` 头；`429` 响应会带 `Retry-After`。

## 8. 机器可读 schema

OpenAPI 3.1 描述见 [open-api.json](./open-api.json)。可导入 Swagger UI、Postman 或代码生成器。schema 与本文档均以 `/v1/*` 为规范路径。

## 9. 安全边界

- 服务只提供播放控制与状态读取，不暴露文件系统、数据库或任意命令执行。
- 默认只监听 `127.0.0.1`；局域网开关是显式 opt-in。
- 不在日志中记录完整 token；设置页展示时也需用户主动复制。
- 开放 API 关闭或重新生成 token 后，旧连接和旧 token 立即失效。
