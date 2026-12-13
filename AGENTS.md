# AGENTS.md

本文件是所有参与 Free MusicDock 开发的 Agent 的**唯一入口契约**。开始任何任务前，先读完本文件，再按 `docs/README.md` 的阅读顺序加载上下文。

## 项目事实

| 项 | 值 |
| --- | --- |
| 产品名 | Free MusicDock |
| 包名 / 版本 | `free-musicdock` / `0.1.0` |
| 仓库 | https://github.com/8bitkevin/free-musicdock |
| 默认分支 | `master` |
| 运行时 | Electron 43 + Vue 3 + TypeScript |
| 构建 | electron-vite 6（见 `docs/adr/0002`） |
| 数据 | SQLite v3 + Kysely（见 `docs/data-ipc.md`） |
| 协议 | `freemusicdock://` |
| 数据目录 | 用户数据目录下的 `Data/`，主库 `free-musicdock.db` |

## 必读顺序

1. `docs/README.md` —— 文档索引与状态
2. `docs/architecture.md` —— 分层、进程职责、依赖方向
3. `docs/roadmap.md` —— 当前阶段与下一任务
4. `docs/engineering.md` —— 质量门禁与编码规范
5. 与任务相关的领域文档：`security.md`、`data-ipc.md`、`playback.md`、`providers.md`、`design-system.md`
6. `docs/tasks.md` 中对应阶段的任务卡

## 常用命令

```bash
corepack enable   # 启用 packageManager 指定的 pnpm
pnpm install --frozen-lockfile  # 安装依赖（CI 使用）
pnpm lint         # ESLint
pnpm typecheck    # 主进程 tsc + 渲染进程 vue-tsc
pnpm test         # Vitest 单元测试
pnpm run audit    # 生产依赖安全审计
pnpm build        # 四个入口完整构建
pnpm dev          # 开发模式
```

目标命令（按任务逐步补齐）：

```bash
pnpm test:e2e
```

## 硬性规则

1. **一次只做一个任务卡**。任务卡编号写在提交信息里，例如 `feat(player): typed ipc contracts`。
2. **不扩大范围**。修 bug 不顺手重构；重构不顺手改产品行为。
3. **不引入 `any`**。边界用 `unknown` + schema 解析；确需例外时写 ADR 或在任务卡中说明。
4. **Domain 层必须纯净**：`src/domain/**` 不得 import `vue`、`electron`、`@renderer/*`、DOM 或 Node API。
5. **渲染进程不得直接使用 Node/文件系统/数据库**（P2 完成后）。所有能力通过 preload 暴露的窄 API。
6. **不新增 `console.log`**。统一使用 `logger`；临时调试日志在提交前删除。
7. **不绕过质量门禁**。`lint` + `typecheck` + 相关单测必须通过；不允许用 `eslint-disable` 掩盖问题。
8. **UI 改动必须遵守 `docs/design-system.md`**：玻璃必须有背景、不得嵌套玻璃、不得自造 blur、必须提供 `prefers-reduced-transparency` 降级。
9. **改数据必须写迁移**。禁止直接改表结构或删除字段；迁移必须可重复执行、可回滚、先备份。
10. **ADR 触发条件**：新增或变更公共接口、协议、权限、数据表结构、核心框架、依赖或许可证时必须写 ADR，采用 `docs/adr/` 现有模板，并在 `docs/adr/README.md` 登记。PR 模板中必须勾选「是否需要 ADR」。
11. **不提交生成物**：`dist/`、`build/`、`node_modules/`、`.trae/` 已在 `.gitignore`。
12. **不伪造验证**。没跑过的命令不要声称通过；无法验证时在交付说明里写明原因。

## Agent 工作流

```text
1. 选任务      从 docs/tasks.md 取当前阶段第一个未完成任务
2. 读上下文    读任务卡列出的文件 + 相关 ADR/领域文档
3. 写计划      列出要改的文件、验证命令、回滚方式（3-8 行即可）
4. 小步实现    一次一个可验证的改动；优先纯函数与测试
5. 本地验证    lint → typecheck → 相关单测 → build（按任务需要）
6. 更新文档    勾选任务、记录偏差、必要时补 ADR
7. 交付说明    改了什么、如何验证、还剩什么风险
```

## 停止条件（必须问用户）

- 需要新增/变更产品行为或 UI 视觉方向。
- 需要引入新依赖、替换核心框架、修改许可证。
- 需要删除用户数据、改变数据目录或协议前缀。
- 需要 GitHub 权限、签名证书、发布密钥。
- 任务卡的前提与现实不符（例如文件/接口不存在）。
- 连续两次验证失败且原因不明确。

## 当前阶段

**v0.1.0 基线维护中**：核心架构、SQLite v3、Liquid Glass、WebDAV 同步、诊断与本地开放 API 已落地。376 例单测，e2e 37 passed / 1 skipped。发布链路尚未完成：macOS 签名与公证待 Developer ID 凭据，Windows 签名暂时搁置，自动更新待接入下载与安装。未签名预览发布已接入：推送 `v*` tag 会自动构建 Windows/macOS 安装包并发布 Release（ADR-0025），正式签名发布仍需手动触发。Windows 性能基线与切歌耗时待补。取流已接入内置「本地取流服务」（主进程启动时自动拉起，手动启动的实例会被复用）：服务只使用 Node 内置模块，无第三方取流依赖；酷我、网易云、酷狗可用；QQ 需登录 Cookie，咪咕受反爬限制，失败自动回退。自定义源脚本使用 `fmd` API。歌词窗口使用独立的 Node 配置。

## 文档维护

- 文档与代码冲突时，以**代码现状**为准，并在同一次提交里修正文档。
- 新增文档必须登记到 `docs/README.md`。
- 任务状态只用 `[ ]` / `[x]` / `[!]`（阻塞）三种标记。
