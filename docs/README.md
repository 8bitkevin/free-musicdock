# Free MusicDock 文档

本目录是 Free MusicDock 的开发与设计文档。`AGENTS.md` 是协作入口契约，本文件是索引。

## 阅读顺序

| 顺序 | 文档 | 解决的问题 |
| --- | --- | --- |
| 1 | [architecture.md](./architecture.md) | 分层、进程职责、依赖方向 |
| 2 | [roadmap.md](./roadmap.md) | 里程碑、退出标准、当前进度 |
| 3 | [engineering.md](./engineering.md) | 质量门禁、编码规范、测试策略 |
| 4 | [security.md](./security.md) | 威胁模型与安全验收 |
| 5 | [data-ipc.md](./data-ipc.md) | SQLite v3、设置、IPC 契约 |
| 6 | [playback.md](./playback.md) | 播放引擎状态机与队列 |
| 7 | [providers.md](./providers.md) | 多音源 Provider 与聚合 |
| 8 | [design-system.md](./design-system.md) | Liquid Glass 设计系统与 Vue 实现 |
| 9 | [performance-baseline.md](./performance-baseline.md) | 启动、内存、搜索与切歌基线 |
| 10 | [open-api.md](./open-api.md) | 本地开放 API 与 OpenAPI 3.1 schema |
| 11 | [tasks.md](./tasks.md) | 可执行任务卡与验收标准 |

## 决策记录

所有关键决策在 [adr/](./adr/README.md) 中，编号后不再修改内容；如决策变化，新增一条 ADR 并在旧条目上标记 `Superseded by ADR-XXXX`。

## 文档状态

| 文档 | 状态 | 最后更新 |
| --- | --- | --- |
| architecture | 生效 | 2026-12-11 |
| roadmap | 生效 | 2026-12-11 |
| engineering | 生效 | 2026-12-11 |
| security | 生效 | 2026-12-11 |
| data-ipc | 生效 | 2026-12-11 |
| playback | 生效 | 2026-12-11 |
| providers | 生效 | 2026-12-11 |
| design-system | 生效 | 2026-12-11 |
| performance-baseline | 生效 | 2026-12-11 |
| open-api | 生效 | 2026-12-11 |
| open-api.json（OpenAPI 3.1 schema） | 生效 | 2026-12-11 |
| tasks | 生效 | 2026-12-11 |

## 文档约定

- 需求与验收标准用中文；代码、命令、路径、类型名用英文。
- 引用源码使用相对路径，例如 `../src/main/app.ts`。
- 任务卡状态：`[ ]` 未开始，`[x]` 完成，`[!]` 阻塞（必须写明原因与解除条件）。
- 设计变更必须同步更新文档，并在交付说明中写明验证命令与回滚方式。
