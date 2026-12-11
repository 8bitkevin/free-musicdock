# 任务卡

## 使用方式

1. 从 `roadmap.md` 当前里程碑按编号取第一个 `[ ]` 任务。
2. 阅读任务卡列出的前置文档与文件。
3. 实现 → 验证 → 勾选 `[x]` → 更新 `roadmap.md` 进度。
4. 若前提不成立或需要产品决策，标 `[!]` 并写明原因。

任务卡格式：

```text
### ID 标题
- 状态: [ ] / [x] / [!]
- 前置: 依赖的任务或条件
- 改动: 预期文件
- 步骤: 3-6 条可执行动作
- 验收: 可运行命令或可观察行为
- 回滚: 如何撤回
```

---

## M0 发版审查整改

### R-01 桌面歌词窗口隔离
- 状态: [x]
- 前置: 无
- 改动: `src/preload/lyric.ts`、`src/shared/lyricIpc.ts`、`src/renderer-lyric/**`、`src/main/modules/winLyric/main.ts`、歌词 E2E
- 步骤: 使用歌词专用窄 preload；开启隔离、沙箱与 Web Security；补生产 CSP；保留 MessagePort 通信；移除全局 GPU 沙箱降级。
- 验收: 歌词显示与控制 E2E 通过；渲染层无 Node 能力；主窗口 IPC 在歌词窗口被拒绝；构建产出两个 preload。
- 回滚: 恢复原 preload 与窗口配置，不涉及用户数据。

### R-02 WebDAV 防丢数据
- 状态: [x]
- 前置: 无
- 改动: `src/infrastructure/sync/**`、`src/infrastructure/sqlite/repositories/syncOplog.ts`、同步测试、ADR-0018
- 步骤: 设备文件上传完整状态操作；只通知新增远端状态；分页恢复全部本地日志；按明确确认的 seq 删除。
- 验收: 对端延迟拉取不丢操作；新设备可读取完整状态；超过 500 条离线操作重启后不丢失；现有双端 E2E 收敛。
- 回滚: 恢复 pending-only 上传与本地队列实现，不涉及数据库结构。

### R-03 取流服务可复现构建与发布门禁
- 状态: [x]
- 前置: 无
- 改动: `build-config/check-local-api.js`、根 `package.json`、CI setup 与 release workflow
- 步骤: 显式安装并审计取流服务锁定依赖；构建前检查；发布前运行 lint、类型、单测、审计与完整 E2E。
- 验收: 子包 `npm ci` 成功；根构建成功；release 的 Windows/macOS Job 均依赖 Quality。
- 回滚: 移除子包安装与构建前置检查，不影响产品代码。

### R-04 发布签名门禁与产物 SHA-256 校验
- 状态: [x]
- 前置: R-03
- 改动: `build-config/build-pack.js`、`build-config/check-release-signing.js`、macOS entitlements、release/beta workflows、ADR-0019
- 步骤: 正式发布缺少签名或公证凭据时构建前失败；启用 hardened runtime；Windows 仅 SHA-256 签名；各平台生成、校验并发布 SHA256SUMS。
- 验收: 签名凭据组合校验通过；entitlements 格式有效；无证书目录包仍可本机构建。真实平台签名验收见阻塞的 T-01/T-01W。
- 回滚: 恢复旧发布配置；不影响应用数据与运行时代码。

### R-05 本地取流服务授权、隐私与取消
- 状态: [x]
- 前置: R-03
- 改动: `tools/local-music-api/server.mjs`、`src/main/modules/localApi/**`、本地服务 IPC/preload、调用方、ADR-0020
- 步骤: 动态端口和每实例 token；Main 窄 IPC 代理；健康实例握手；Origin 拒绝与限流；日志脱敏；AbortSignal 贯穿上游请求。
- 验收: 无 token 401、非法 Origin 403、限流 429、断连取消、日志无歌曲信息；应用内健康 IPC E2E 通过。
- 回滚: 恢复旧服务与调用方；不影响用户数据。

### R-07 数据库迁移原子性与可见降级
- 状态: [x]
- 前置: 无
- 改动: `src/infrastructure/sqlite/migrate.ts`、`src/main/utils/v3db.ts`、`src/main/app.ts`、迁移测试
- 步骤: 全部待执行迁移与完整性/结构校验同事务；失败整体回滚；仅成功后设置初始化标记；降级显示警告。
- 验收: 后续迁移失败时前序表回滚；无待迁移版本仍检查结构；类型与既有迁移测试通过。
- 回滚: 恢复逐版本事务与旧初始化流程，不涉及新业务数据变更。

### R-06 播放与搜索请求真正取消
- 状态: [x]
- 前置: R-05
- 改动: `src/renderer/core/player/action.ts`、`src/renderer/core/music/**`、`src/renderer/utils/musicSdk/**`、`tests/unit/music-abort.test.ts`
- 步骤: 切歌、停止与音质/换源重试共享 AbortSignal；旧 SDK 请求对象绑定取消信号；聚合搜索把信号传入各音源底层请求；取消错误不再触发换源或重试。
- 验收: 请求前取消直接拒绝；请求中取消调用 `cancelHttp`；请求结束移除监听；类型、lint 与单测通过。
- 回滚: 移除信号透传，恢复只做请求前后状态检查，不影响数据与播放结果。

### R-08 渲染层文件能力白名单
- 状态: [x]
- 前置: 无
- 改动: `src/main/modules/fs/**`、`src/main/modules/winMain/main.ts`、`tests/unit/fs.test.ts`、ADR-0023
- 步骤: 除 `exists` 外的文件操作校验路径白名单；系统对话框选择的路径登记为本次会话授权；`copy` / `move` 同时校验源与目标；符号链接与 `..` 逃逸统一拒绝。
- 验收: 白名单外操作被拒绝；对话框授权后可读写；主题编辑与自定义源导入不受影响；相关单测通过。
- 回滚: 移除路径校验，恢复原 fs 行为，需重新评估风险。

### R-09 取流限流熔断与失败缓存
- 状态: [x]
- 前置: R-05
- 改动: `tools/local-music-api/server.mjs`、`tests/unit/local-music-api.test.ts`、`src/renderer/core/useApp/usePlayer/usePlayEvent.ts`
- 步骤: 识别平台“操作太频繁”并进入 10 分钟冷却；同一歌曲失败结果缓存 60 秒；限制单源候选与取址次数；连续 5 首失败后停止自动切歌并提示。
- 验收: 限流后后续请求不再访问该平台；重复失败请求不再触达平台；连续失败不再无限切歌；相关单测通过。
- 回滚: 移除冷却、失败缓存与切歌上限，恢复原有重试行为。

### R-10 移除 AGPL 取流依赖
- 状态: [x]
- 前置: R-09
- 改动: `tools/local-music-api/server.mjs`、`build-config/build-after-pack.js`、根 `package.json`、CI setup、`docs/engineering.md`、ADR-0024
- 步骤: 用自有实现替换 `web-music-api` 的酷我与咪咕 provider；删除子包 `package.json` / `package-lock.json` 与 `setup:local-api`；移除构建前依赖检查；咪咕标记为不可用并回退。
- 验收: 仓库内不再出现 `web-music-api`；取流服务零 npm 依赖可启动；`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 通过。
- 回滚: 恢复子包依赖与旧 provider 实现，不涉及用户数据与数据库结构。

## M1 发布链路

### T-01 macOS 签名与公证
- 状态: [!]
- 前置: Developer ID Application 证书与 Apple 公证凭据
- 阻塞: 配置已落地，但当前环境没有证书与 Apple 公证凭据；配置 GitHub release secrets 后执行真实验收。
- 改动: `build-config/build-pack.js`、`.github/workflows/release.yml`、`docs/roadmap.md`
- 步骤: 配置证书与公证环境变量；启用 hardened runtime 与 entitlements；在 CI 中完成签名、公证与 stapling；验证安装包可正常启动。
- 验收: macOS x64 与 arm64 产物通过 `spctl` 与公证校验。
- 回滚: 关闭签名与公证步骤，保留未签名构建用于本机测试。

### T-02 自动更新接入
- 状态: [ ]
- 前置: T-01；`publish/version.json` 与 Release 资产可访问
- 改动: `src/domain/update/**`、`src/main/modules/updater/**`、`publish/**`
- 步骤: 接入更新清单签名校验；实现 stable/beta 通道选择；下载与安装前校验版本、平台、架构与哈希；保留 rollback 决策。
- 验收: 旧版本可检测、下载并安装新版本；篡改清单被拒绝；rollback 可回到上一版本。
- 回滚: 关闭自动更新开关，保留手动下载入口。

## M2 质量与性能基线

### T-03 Windows 性能基线
- 状态: [!]
- 前置: Windows 10/11 测试机与可用自定义源
- 改动: `docs/performance-baseline.md`、`scripts/measure-baseline.cjs`
- 步骤: 在 Windows 执行 `pnpm build && pnpm run baseline`；记录冷启动、空闲内存、搜索 P95 与切歌耗时；补充测试音源说明。
- 验收: 数据写入文档，后续版本可对比。
- 解除条件: 提供 Windows 环境与测试音源。
- 回滚: 删除新增基线数据，不影响产品代码。

### T-04 10k 列表性能回归
- 状态: [ ]
- 前置: 现有虚拟列表实现
- 改动: `tests/e2e/**`、`docs/performance-baseline.md`
- 步骤: 构造 10k 条列表；测量滚动帧率与搜索响应；在 CI 中保留可重复的性能断言。
- 验收: 10k 列表滚动稳定 60fps，搜索响应在基线内。
- 回滚: 移除新增性能用例。

## M3 扩展能力

### T-05 自定义源脚本 fmd API
- 状态: [ ]
- 前置: 无
- 改动: `docs/providers.md`、`src/main/modules/userApi/**`、示例脚本
- 步骤: 编写 `fmd` API 参考与迁移说明；提供最小可用脚本模板；在设置页展示当前 API 版本。
- 验收: 使用模板脚本可完成搜索与取流；旧 `lx` 脚本按迁移说明改写后可加载；错误信息可定位。
- 回滚: 保留 API 版本开关，必要时回退文档与模板。

### T-06 插件运行时接线
- 状态: [ ]
- 前置: T-05
- 改动: `src/main/modules/plugin/**`、`src/main/ipc/**`、设置页
- 步骤: 接入 manifest 与完整性校验；实现安装、启用/禁用、回滚与卸载；补齐权限展示。
- 验收: 插件安装与卸载可重复执行；校验失败拒绝加载。
- 回滚: 关闭插件入口，已有插件保持停用。

## M4 同步与诊断

### T-07 敏感设置加密与 WebDAV 传输限制
- 状态: [x]
- 前置: 无
- 改动: `src/infrastructure/sqlite/settings.ts`、`src/main/utils/v3db.ts`、JSON 降级写入、WebDAV URL 校验、OpenAPI E2E
- 步骤: 使用 Electron `safeStorage` 加密 WebDAV 密码与 OpenAPI 读写 token；旧明文一次性迁移；读取失败回退为空；JSON 降级不写秘密；公网 WebDAV 仅 HTTPS。
- 验收: SQL 原始行不含明文；真实 safeStorage E2E 鉴权成功；加密失败不阻塞普通设置；仅本机 WebDAV 允许 HTTP。
- 回滚: 恢复明文字段会要求用户重新保存；不从密文自动降级为明文。

### T-08 扩展同步实体
- 状态: [ ]
- 前置: T-07
- 改动: `src/domain/sync/**`、`src/main/modules/sync/**`、v10 迁移
- 步骤: 将歌词、下载记录、播放历史纳入 oplog；定义冲突策略；补充双端收敛测试。
- 验收: 双端经 WebDAV 收敛；冲突落库并可诊断。
- 回滚: 关闭新增实体同步，不影响设置与列表同步。
