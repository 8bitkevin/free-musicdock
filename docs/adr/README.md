# 架构决策记录（ADR）

| 编号 | 标题 | 状态 |
| --- | --- | --- |
| [0001](./0001-keep-electron.md) | 继续使用 Electron | Accepted |
| [0002](./0002-electron-vite.md) | 使用 electron-vite 构建 | Accepted |
| [0003](./0003-pinia-layered-domain.md) | Pinia + 分层 Domain | Accepted |
| [0004](./0004-sqlite-kysely.md) | SQLite v3 + Kysely | Accepted |
| [0005](./0005-typed-ipc-zod.md) | Zod 类型化 IPC | Accepted |
| [0006](./0006-liquid-glass-vue.md) | Liquid Glass 采用 Vue 自建组件 | Accepted |
| [0007](./0007-platform-support.md) | 平台支持范围 | Accepted |
| [0008](./0008-tag-based-release.md) | Tag 触发发布 + 环境审批 | Accepted |
| [0009](./0009-version-baseline.md) | 技术栈版本基线 | Accepted |
| [0010](./0010-drop-linux-support.md) | 移除 Linux 支持 | Accepted |
| [0011](./0011-user-api-sandbox-manifest.md) | 自定义源宿主沙箱与 manifest 权限 | Accepted |
| [0012](./0012-audio-graph-injected-backend.md) | AudioGraph 通过注入音频后端访问 Web Audio | Accepted |
| [0013](./0013-provider-contract-registry.md) | 统一音源 Provider 契约与注册表 | Accepted |
| [0014](./0014-cancelled-error-code.md) | 错误码新增 CANCELLED | Accepted |
| [0015](./0015-open-api-v1-prefix.md) | 开放 API 增加 /v1 前缀别名 | Accepted |
| [0016](./0016-webdav-hlc-lww-sync.md) | WebDAV 同步采用 HLC/LWW 与设备文件 | Superseded by ADR-0018 |
| [0017](./0017-desktop-lyric-isolated-preload.md) | 桌面歌词使用隔离的窄 preload | Accepted |
| [0018](./0018-webdav-snapshot-ops.md) | WebDAV 设备文件保存完整状态操作 | Accepted |
| [0019](./0019-release-signing-and-checksums.md) | 正式发布强制签名、公证与 SHA-256 校验 | Accepted |
| [0020](./0020-local-api-main-broker.md) | 本地取流服务由 Main 代理并实行实例授权 | Accepted |
| [0021](./0021-sensitive-settings-safe-storage.md) | 敏感设置使用系统安全存储加密 | Accepted |
| [0022](./0022-atomic-sqlite-migrations.md) | SQLite 启动迁移整体原子化 | Accepted |
| [0023](./0023-renderer-fs-path-allowlist.md) | 渲染层文件能力限制在白名单路径 | Accepted |
| [0024](./0024-self-hosted-stream-providers.md) | 取流服务改为自有实现并移除 AGPL 依赖 | Accepted |
| [0025](./0025-unsigned-preview-release.md) | 未签名预览发布通道 | Accepted |
| [0026](./0026-liquid-glass-v2-optics.md) | Liquid Glass v2 采用逐元素透镜折射与场景化主题 | Accepted |
| [0027](./0027-glass-default-theme.md) | 新增晴空琉璃主题并移除跟随系统主题 | Accepted |

## 新增 ADR

1. 复制任意现有 ADR 的格式。
2. 编号递增，文件名 `NNNN-short-title.md`。
3. 在本表登记。
4. 决策变更时新增 ADR，并在旧条目状态写 `Superseded by ADR-NNNN`，不要修改旧内容。
5. PR 模板需勾选「是否需要 ADR」，勾选「需要」时附 ADR 链接。
