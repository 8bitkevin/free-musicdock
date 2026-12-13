# ADR-0025: 未签名预览发布通道

- 状态: Accepted
- 日期: 2026-12-13
- 决策者: 8bitkevin

## 背景

ADR-0019 要求正式 `publish=always` 发布必须提供代码签名与 Apple 公证凭据，因此没有证书时 tag 发布会在构建前失败。当前没有 Developer ID 与 Windows 签名证书，但需要在 GitHub 上自动构建并向小范围测试者分发安装包，本地打包既不可追溯也容易漏产物。

## 决策

- 新增 `release-unsigned.yml`：由 `v*` tag 或手动 `workflow_dispatch`（输入 tag）触发，构建 Windows x64 / arm64 的 Setup 与 7z 免安装包、macOS x64 / arm64 的 dmg，生成并校验 `SHA256SUMS`，创建或更新对应 GitHub Release。
- 发布前校验 tag、`package.json` 与 `publish/version.json` 三者版本一致；任一不一致直接失败并提示先执行 `pnpm run publish <版本>` 并提交，避免已安装客户端检测不到更新。
- 产物保持未签名、未公证；Release 说明固定标注 macOS Gatekeeper 与 Windows SmartScreen 的放行方式，并说明应用内只做版本提示、不支持自动安装更新。
- 未签名通道不绑定 `release` 审批环境，不要求签名 secrets。
- 正式签名发布 `release.yml` 改为仅 `workflow_dispatch` 触发，继续要求签名凭据与 `release` 环境审批；证书就绪后由它负责正式发布。
- macOS 使用原生 runner 构建：x64 用 `macos-15-intel`，arm64 用 `macos-latest`；Windows 在 `windows-latest` 上交叉打包 arm64。

## 后果

- 打 tag 即可获得公开可下载的安装包，分发不再依赖本地打包。
- macOS 自动更新仍不可用（Squirrel.Mac 需要有效签名与 zip 产物），应用内“软件更新”只负责检查与提示。
- Windows 可能触发 SmartScreen 提示，产物不具备发布者身份校验，不能视为通过分发验收。
- 签名正式发布路径保持不变，待证书就绪后可直接启用。

## 备选

- 继续本地打包分发：不可追溯、容易漏产物，也无法保证版本文件一致。
- 无证书仍使用 `publish=always`：被签名门禁阻断，无法产出。
- 仅上传 Actions artifact：下载需要 GitHub 账号，不适合直接发给测试者。
