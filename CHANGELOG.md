# Free MusicDock Changelog

## [0.2.0](https://github.com/8bitkevin/free-musicdock/compare/v0.1.0...v0.2.0) - 2026-12-13

### 新增

- 新增浅色主题「晴空琉璃」：淡蓝天空场景与纯透明玻璃质感
- 晴空琉璃成为默认主题

### 变更

- 移除「道法自然」跟随系统主题：主题改为仅随用户选择切换，亮/暗主题对设置不再可用
- 原跟随系统设置升级后会自动落到系统深浅色对应的内置主题，重新选择一次即固定，无需其他迁移

## 0.1.0

首个版本。

### 功能

- 多音源搜索、歌单与排行榜聚合
- 播放队列、稍后播放、历史与播放列表管理
- 歌词解析、桌面歌词与状态栏歌词
- 均衡器、混响、变速不变调
- 本地音乐、下载、收藏与歌单管理
- 自定义源扩展与音源健康度降级
- WebDAV 数据同步与冲突诊断
- Scheme URL 与本地开放 API

### 工程

- Electron 43 + Vue 3 + TypeScript strict
- electron-vite 6 + pnpm 12 + Node 22
- SQLite v3 + Kysely，版本化迁移与备份
- Liquid Glass 设计系统
- Vitest 单元测试与 Playwright E2E

### 平台

- Windows 10 及以上（x64 / arm64）
- macOS（Intel / Apple Silicon）
