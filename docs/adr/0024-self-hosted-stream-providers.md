# ADR-0024: 取流服务改为自有实现并移除 AGPL 依赖

- 状态: Accepted
- 日期: 2026-12-11
- 决策者: 8bitkevin

## 背景

本地取流服务原先依赖 `web-music-api` 获取酷我、咪咕等平台的搜索与播放地址。该库以 AGPL-3.0 发布，而本项目整体采用 Apache-2.0：只要发行包含它的安装包，就需要按 AGPL 提供对应源码并接受其强 Copyleft 约束，与项目的许可证策略冲突。该库同时依赖 `crypto-js`、`js-md5`，并引入了额外的安装、审计与打包步骤。

## 决策

- 取流服务只使用 Node 内置模块实现各平台协议，不引入任何第三方取流库。
- 酷我使用公开搜索页与 mobi 签名取址接口，mp3 失败时用 antiserver 兜底；网易云、酷狗保留现有自有实现。
- 咪咕取流受平台反爬限制，标记为 `disabled` 并给出原因，请求自动回退到其他可用平台。
- 删除 `tools/local-music-api` 的 `package.json` / `package-lock.json` 与 `pnpm setup:local-api`，同时移除构建前依赖检查和 CI 子包安装步骤。
- 根 `pnpm run audit` 只审计根项目的生产依赖。

## 后果

- 发行包中不再包含 AGPL 代码，许可证义务与项目 Apache-2.0 一致。
- 取流服务的构建打包与本地开发少一个安装步骤，启动不再依赖子包 `node_modules`。
- 平台协议由项目自行维护：平台接口变化时需要在 `server.mjs` 内更新，而不是升级第三方库。
- 咪咕平台不可用，相关歌曲由其他平台候选回退承接。

## 备选

- 继续使用 `web-music-api` 并接受 AGPL：与项目许可证策略冲突，发行时需额外履行 AGPL 义务。
- 引入 metowolf/Meting 等 MIT 实现：项目为 PHP 服务，无法直接嵌入 Electron 运行时，需要额外部署与跨进程协议。
