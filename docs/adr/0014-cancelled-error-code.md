# ADR-0014: 错误码新增 CANCELLED

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

StreamResolver 必须支持 `AbortSignal`。快速切歌时旧请求被取消属于正常控制流，不应计入源健康度，也不应触发重试；仅用 `TIMEOUT` 或比较错误文案无法与真实超时区分。

## 决策

- 在 `AppErrorCode` 中新增 `CANCELLED`，默认 `retryable: false`。
- 取消由调用方 `AbortSignal` 或过期 `requestId` 触发；Resolver 抛出 `AppError({ code: 'CANCELLED' })`。
- 超时仍使用 `TIMEOUT`，默认可重试。
- 同步更新 `docs/architecture.md` 的错误码列表。

## 后果

- PlaybackEngine 可明确区分“用户切歌”和“网络超时”，避免错误提示与自动跳过误判。
- 取消不写入缓存、不记录 Provider 失败。
- 其他模块新增错误码时仍需遵循同一分类方式。

## 备选

- 复用 `TIMEOUT` 并在 `details.reason` 标记取消：调用方仍需读取附加字段，容易误判。
- 使用原生 `AbortError`：脱离统一 `AppError` 契约，错误分类不一致。
