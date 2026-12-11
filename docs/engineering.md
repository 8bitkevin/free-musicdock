# 工程规范与质量门禁

## 1. 质量门禁（CI 必过）

| 顺序 | 命令 | 目标阶段 | 说明 |
| --- | --- | --- | --- |
| 1 | `pnpm lint` | 已有 | ESLint 10 flat config（`eslint.config.mjs`） |
| 2 | `pnpm typecheck` | 已有 | `tsc`（main）+ `vue-tsc`（renderer） |
| 3 | `pnpm test` | 已有 | Vitest；Domain 层覆盖率目标 ≥ 80% |
| 4 | `pnpm test:e2e` | 已有 | Playwright：启动、搜索、播放、切歌、歌词、设置持久化 |
| 5 | `pnpm build` | 已有 | 四入口构建 |
| 6 | `pnpm run audit` | 已有 | 生产依赖审计；0 high/critical 才通过 |
| 7 | 签名/公证校验 | 发布链路 | Windows 签名、macOS notarize |

CI 要求：

- PR 到 `master` 必须跑 1-5。
- 发布 workflow 由 `v*` tag 或手动触发；Windows/macOS 发布 Job 均依赖 Ubuntu `Quality` Job，后者必须通过 lint、类型检查、单测、生产依赖审计与完整常规 E2E，平台发布 Job 绑定 `release` environment 审批。
- 正式发布必须配置 `CSC_LINK`、`CSC_KEY_PASSWORD`；macOS 还需完整的 Apple 公证凭据组（workflow 默认使用 `APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD`、`APPLE_TEAM_ID`）。缺少凭据时构建前失败，不允许静默发布未签名产物。
- Windows/macOS 发布分别生成 `SHA256SUMS-windows`、`SHA256SUMS-macos` 并重新校验，tag 发布时上传 Release；beta 产物同样使用 SHA-256，不再使用 MD5。
- 构建矩阵：`windows-latest`、`macos-latest`；`ubuntu-latest` 作为静态检查与单测环境。

## 2. 编码规范

### 2.1 文件与模块

| 类型 | 上限 | 超出处理 |
| --- | --- | --- |
| Vue 组件 | 300 行 | 拆子组件 / 抽 composable |
| TS 模块 | 400 行 | 按职责拆分 |
| 单函数 | 50 行 | 抽纯函数 |
| 参数 | 4 个 | 改为对象参数 |

### 2.2 TypeScript

- `strict: true`，禁止 `any`、`@ts-ignore`、`@ts-expect-error`（确需例外必须写 ADR）。
- 边界输入先 `unknown`，再用 Zod/TypeBox 解析。
- 公开函数必须有显式返回类型；内部函数可推断。
- 不使用非空断言 `!` 处理外部数据。

### 2.3 导入边界

- `src/domain/**` 不得 import `vue`、`electron`、`@renderer/*`、`@main/*`、`node:*`。
- Presentation 不得直接 import Infrastructure 实现，只能通过 Application/Domain 接口。
- 禁止跨 feature 深层导入：`features/a` 不得 import `features/b/internal/*`。
- 跨层引用必须使用路径别名（`@main`、`@preload`、`@renderer`、`@shared`、`@domain`、`@common`、`@lyric`、`@static`、`@root`），禁止相对路径跨层导入。
- 环境变量统一经 `src/shared/env.ts` 的 `parseAppEnv` 解析与校验，不得散落读取 `process.env.NODE_ENV`（渲染层构建期常量除外）。

### 2.4 日志与错误

- 统一 `logger`，禁止 `console.log`。
- 日志字段：`time`、`level`、`module`、`requestId`、`code`、脱敏后的 `url`/`path`。
- 禁止记录歌词全文、完整文件路径、token、Cookie。
- 错误必须带 `code`（见 `architecture.md` 错误分类），禁止用字符串匹配错误。

### 2.5 异步与取消

- 所有可取消操作接受 `AbortSignal`。
- 请求/播放切换使用 `requestId`，过期响应直接丢弃。
- 禁止用模块级布尔标志协调并发。

## 3. 测试策略

| 层 | 工具 | 重点 |
| --- | --- | --- |
| Domain 纯函数 | Vitest | 队列、匹配、歌词解析、状态机迁移 |
| Infrastructure | Vitest + 临时 SQLite | repository、迁移、设置读写 |
| IPC 契约 | Vitest | schema 解析、错误码、发送方校验 |
| Provider | Vitest + fixtures | 搜索/歌词/链接解析的固定样本 |
| E2E | Playwright | 启动、搜索、播放、切歌、歌词窗口、设置持久化 |

测试数据：

- Provider 使用录制的响应 fixtures，CI 不打真实外网。
- 时间/随机数通过注入或 fake timers 控制。
- SQLite 测试使用临时目录，结束删除。

## 4. 依赖策略

- 只用官方 npm 源；禁止 `github:` fork 依赖。
- 根项目包管理器固定为 pnpm（`packageManager` 字段 + Node 22）；`pnpm-lock.yaml` 必须提交，CI 使用 `pnpm install --frozen-lockfile`。
- `tools/local-music-api` 是随应用发布的取流服务，只使用 Node 内置模块，不安装任何 npm 依赖，因此没有独立 lockfile 与安装步骤；根 `pnpm run audit` 覆盖全部生产依赖。
- `overrides` 禁止写 `"latest"`，必须固定版本。
- 新增依赖必须说明：用途、体积、许可证、替代方案。
- 原生模块（better-sqlite3、font-list）升级必须验证 Windows/macOS ABI。

## 5. 提交与 PR

提交信息使用 Conventional Commits：

```text
feat(player): add typed ipc contracts
fix(playback): drop stale stream response by requestId
docs(adr): add adr for sqlite schema v3
```

PR 必须包含：

- 关联任务卡编号；
- 改动摘要；
- 验证命令与结果；
- 风险与回滚方式；
- UI 改动附前后截图（Liquid Glass 需暗色/亮色各一张）。

## 6. 文档规则

- 新增公共接口/协议/表结构，必须同步更新对应文档。
- 关键决策写 ADR；ADR 一经合并只增不改。
- 任务完成后勾选 `docs/tasks.md`，并在 `docs/roadmap.md` 更新进度。

## 7. 性能预算

| 指标 | 预算 |
| --- | --- |
| 冷启动到可交互 | < 1.5 s |
| 空闲内存 | < 250 MB |
| 10k 列表滚动 | 60 fps，无 > 50 ms 长任务 |
| 聚合搜索 P95 | < 1.5 s |
| 切歌到出声（URL 已缓存） | < 300 ms |
| 玻璃层数量 | 同屏 ≤ 3 个大面积 blur 层 |

超过预算的改动必须附测量数据，否则不合并。
