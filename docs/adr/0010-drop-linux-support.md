# ADR-0010: 移除 Linux 支持

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin
- 取代: ADR-0007 中的平台支持范围

## 背景

项目定位为面向普通用户的免费音乐播放器，发布与验证渠道集中在 Windows 与 macOS。Linux 侧没有持续的分发、签名与回归验证条件，同时 Wayland/X11 差异带来额外兼容代码与测试成本。继续声明支持 Linux 会形成无法兑现的支持承诺。

## 决策

- 支持范围收敛为 **Windows 10+** 与 **macOS（Intel / Apple Silicon）**。
- 删除 electron-builder 的 `linux` / `appImage` 配置与 `pack:linux*`、`publish:linux*` 脚本。
- 删除 release 与 beta-pack workflow 中的 Linux 发布 job 及 Linux 产物。
- 移除 `isLinux`、Wayland 判断、Linux 全屏/透明/鼠标事件兼容分支；`getPlatform()` 只返回 `windows` 或 `mac`。
- 保留在 ubuntu runner 上执行 lint、typecheck、单测、构建与 E2E 的质量门禁，仅作为 CI 环境，不产出 Linux 安装包。

## 后果

- Linux 用户不再获得构建产物与问题支持。
- 平台分支与打包配置减少，桌面歌词、全屏与窗口行为只需覆盖两套系统。
- 后续如需恢复 Linux，必须新增 ADR，并补齐构建、发布与回归验证。
- ADR-0007 中关于 Linux 的描述以本条为准。

## 备选

- 保留 Linux 社区构建：缺少签名与持续验证，容易产生长期无法修复的兼容问题。
- 仅保留 X11、不支持 Wayland：仍需维护一套无法在 CI 中验证的代码路径。
