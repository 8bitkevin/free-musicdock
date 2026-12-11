# ADR-0001: 继续使用 Electron

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

产品需要跨平台桌面窗口、托盘、全局热键、系统媒体键、代理、自动更新，以及一致的 Web Audio / AudioWorklet / MediaSession 行为。

## 决策

继续使用 Electron 43+，不迁移到 Tauri 或其他 WebView 容器。

## 后果

- 包体较大，但音频与系统集成行为一致。
- 原生模块（better-sqlite3、font-list）需要 ABI 重建与三平台验证。
- 可以复用现有窗口/托盘/更新代码。

## 备选

- Tauri：包体小，但各平台 WebView 的音频与媒体会话差异大。
- 纯 Web：无法覆盖文件系统、全局热键、托盘、自动更新。
