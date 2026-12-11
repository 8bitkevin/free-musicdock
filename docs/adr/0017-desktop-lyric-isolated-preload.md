# ADR-0017: 桌面歌词使用隔离的窄 preload

- 状态: Accepted
- 日期: 2026-12-11
- 决策者: 8bitkevin

## 背景

桌面歌词窗口此前启用 Node Integration，并关闭上下文隔离、沙箱与 Web Security。歌词和主题包含外部元数据，一旦渲染层出现注入问题，攻击面会直接扩大到 Node 与用户文件。歌词窗口不需要主窗口的文件、下载、数据库、HTTP 等能力。

## 决策

- 歌词窗口开启 `contextIsolation`、`sandbox` 与 `webSecurity`，关闭 `nodeIntegration`。
- 新增独立 `lyric-preload.js`，只放行 `winLyric_*` 与主题变更 IPC；主窗口继续使用现有 preload。
- MessagePort 不能穿过 `contextBridge`，由歌词 preload 接收后通过窗口内 `postMessage` 转交，不向渲染层暴露原始 `ipcRenderer`。
- 歌词 HTML 使用生产 CSP，内联初始化逻辑迁移到打包后的 `bootstrap.ts`。
- 不再全局添加 `--disable-gpu-sandbox`；如后续特定平台出现兼容问题，单独记录并按最小范围处理。

## 后果

- 歌词渲染层不再持有 Node、文件系统、主窗口管理或任意 IPC 能力。
- 构建需同时产出主窗口与歌词窗口两个 preload 入口。
- 歌词与主窗口仍通过 MessageChannelMain 通信，播放数据链路不变。

## 备选

- 与主窗口共用完整 preload：改动较少，但会向歌词窗口暴露不必要的文件、网络和下载能力，不符合最小权限原则。
- 仅开启隔离但保留完整 API：可降低部分风险，却无法限制 XSS 后的桥接调用，防护不足。
