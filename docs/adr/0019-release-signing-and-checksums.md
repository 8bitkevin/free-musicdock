# ADR-0019: 正式发布强制签名、公证与 SHA-256 校验

- 状态: Accepted
- 日期: 2026-12-11
- 决策者: 8bitkevin

## 背景

原有发布流程可能在没有证书时静默生成未签名产物，且仅输出 MD5。MD5 不适合作为发布完整性校验，macOS 也未启用 hardened runtime 与公证。

## 决策

正式 `publish=always` 构建必须提供对应平台的代码签名证书；macOS 同时必须提供完整公证凭据。缺少凭据时在构建前失败。macOS 使用 hardened runtime 与最小 JIT/可执行内存 entitlements，Windows 只使用 SHA-256 签名算法。Windows、macOS 均生成并校验 `SHA256SUMS`，tag 发布时将对应文件上传到 Release。

本机 `pack:*` 和目录包仍允许无签名构建，供开发测试使用；这不代表通过分发验收。

## 后果

- 正式发布不会再静默降级为未签名或未经公证的产物。
- 发布依赖 GitHub `release` 环境中的证书与 Apple 公证 secrets。
- 真实签名、公证、Gatekeeper 与 Windows SmartScreen 验收仍需对应凭据和平台环境。

## 备选

- 继续允许未签名正式发布：用户无法验证发布者，macOS 分发体验与安全验收不合格。
- 仅打印 MD5：不能作为现代发布完整性校验基线。
