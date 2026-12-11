# ADR-0009: 技术栈版本基线

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

项目运行时较新，但 UI 与工具链版本参差，且存在 types 与运行时错代。需要一条可验证、互相兼容的版本基线，避免“各自升到最新”导致不可复现。

## 决策

以 Electron 43 为运行时基线，按以下组合对齐：

| 组件 | 版本 | 说明 |
| --- | --- | --- |
| Electron | 43.8.13 | 实测内置 Node 24.22.3 / Chromium 150.0.7871.250 |
| Node types | `@types/node@24.19.4` | 与运行时 Node 24 对齐，不用 26 |
| Vue | 3.5.47 | 同 major 升级，解锁 Pinia 4 / Router 5 前置 |
| Vue Router | 4.5.1（暂留） | Router 5 peer 要求 Vite 7/8，必须与 electron-vite 同步升级 |
| Pinia | 4.1（目标） | peer 要求 Vue ^3.5.11、TS >=5.6 |
| TypeScript | 5.9.3 | **不升 TS 7**：typescript-eslint 8.75 peer 为 `<6.1.0` |
| vue-tsc | 3.4.1 | 与 TS 5.9、Vue 3.5 兼容 |
| Vitest | 5.1.2 | 单元测试 |
| browserslist | `Electron 43.0` | 不能写 `Electron 43`，browserslist 需要小版本号 |
| electron-vite | 6（目标） | peer 支持 Vite 6/7/8 |
| Vite | 8（目标） | 与 electron-vite 6、Router 5 一致 |
| ESLint | 10（目标） | typescript-eslint 8.75、eslint-plugin-vue 10 均支持 |
| Electron Builder | 26.18 | 当前稳定，保留 |
| better-sqlite3 | 13.2 | 原生模块，按 Electron ABI 重建 |

## 后果

- `typecheck`、`test`、`build` 已在当前基线上通过。
- Vue 3.5 升级风险低，但需要回归播放/歌词/主题页面。
- Router 5 与 ESLint 10 必须等到 P1，不得提前单独升级。
- TS 7 在 lint 生态支持前不采用。

## 备选

- 全部升最新：TS 7 与 typescript-eslint 冲突，Router 5 与 webpack 构建冲突。
- 全部保持当前版本：Vue 3.3 阻塞 Pinia 4 / Router 5，工具链继续落后。
