# ADR-0002: 使用 electron-vite 构建

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

桌面端需要同时构建 main、preload、renderer、歌词窗口与 user API 入口。手写 webpack 配置分散，开发启动与 HMR 慢，新成员上手成本高。

## 决策

使用 electron-vite（Vite 7+）统一 main、preload、renderer 配置；electron-builder 负责打包。

## 后果

- 开发 HMR 更快，配置更集中。
- 资源管线（svg、pug、less、worker、renderer-scripts）统一由 Vite 处理。
- 构建入口由 `electron.vite.config.ts` 管理。

## 备选

- 继续 webpack：维护成本持续上升。
- 其他打包器：生态与 Electron 集成不如 electron-vite 成熟。
