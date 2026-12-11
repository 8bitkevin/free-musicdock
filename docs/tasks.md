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

## M1 发布链路

### T-01 macOS 签名与公证
- 状态: [ ]
- 前置: Developer ID Application 证书与 Apple 公证凭据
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

### T-05 自定义源脚本 fmd API 与兼容层
- 状态: [ ]
- 前置: 无
- 改动: `docs/providers.md`、`src/main/modules/userApi/**`、示例脚本
- 步骤: 编写 `fmd` API 参考；保留 `lx` 兼容别名并补充说明；提供最小可用脚本模板；在设置页展示当前 API 版本。
- 验收: 使用模板脚本可完成搜索与取流；旧 `lx` 脚本可直接加载；错误信息可定位。
- 回滚: 保留 API 版本开关，必要时回退文档与模板。

### T-06 插件运行时接线
- 状态: [ ]
- 前置: T-05
- 改动: `src/main/modules/plugin/**`、`src/main/ipc/**`、设置页
- 步骤: 接入 manifest 与完整性校验；实现安装、启用/禁用、回滚与卸载；补齐权限展示。
- 验收: 插件安装与卸载可重复执行；校验失败拒绝加载。
- 回滚: 关闭插件入口，已有插件保持停用。

## M4 同步与诊断

### T-07 WebDAV 密码加密
- 状态: [ ]
- 前置: 无
- 改动: `src/infrastructure/sqlite/settings.ts`、`src/main/modules/sync/**`
- 步骤: 使用 Electron `safeStorage` 加密 WebDAV 密码；读取失败时回退为空并要求重新填写；补充单测。
- 验收: 设置库中不再出现明文密码；同步连接正常。
- 回滚: 恢复明文字段并提示用户重新保存。

### T-08 扩展同步实体
- 状态: [ ]
- 前置: T-07
- 改动: `src/domain/sync/**`、`src/main/modules/sync/**`、v10 迁移
- 步骤: 将歌词、下载记录、播放历史纳入 oplog；定义冲突策略；补充双端收敛测试。
- 验收: 双端经 WebDAV 收敛；冲突落库并可诊断。
- 回滚: 关闭新增实体同步，不影响设置与列表同步。
