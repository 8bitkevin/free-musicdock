# ADR-0011: 自定义源宿主沙箱与 manifest 权限

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

自定义源（UserApi）脚本在隐藏窗口中运行，脚本不可信，必须假设其可能尝试访问任意网络与本地能力。宿主需要沙箱、域名白名单与请求限额。

## 决策

- 宿主窗口启用 `sandbox: true`、`contextIsolation: true`、关闭 `nodeIntegration`。
- 宿主 preload 改为单文件构建，只依赖 `electron`；网络与编解码统一经 Main 的 `HTTP_REQUEST_CHANNEL` / `CRYPTO_SYNC_CHANNEL` / `ZLIB_*` 桥。
- 自定义源脚本头新增可选 `@network` 字段，声明可访问域名（逗号/空格分隔，支持 `*.example.com`）。
- 兼容策略：未声明 `@network` 的脚本按放行处理；声明了则严格按白名单校验，空声明视为禁止联网。
- 新导入脚本保存 sha256 `checksum`，加载前校验；首次加载时补写 checksum 并按兼容策略补 `network: ['*']`。
- 请求限额：120 次/分钟、并发 8、单请求最长 60 秒；超限返回 `RATE_LIMITED` / `CONCURRENCY_LIMITED`。
- 未授权域名返回 `DOMAIN_NOT_ALLOWED`。
- 二进制响应通过 `responseEncoding: 'base64'` 保留原始字节，脚本侧再解码。

## 后果

- 脚本无法绕过 Main 直接访问网络，域名与限额可统一审计。
- 未声明域名的脚本无需修改即可继续使用；脚本作者可逐步补 `@network` 收紧权限。
- `formData` 暂不支持，需要后续扩展统一网络层。
- 宿主实现可通过整体 revert 回滚。

## 备选

- 默认拒绝所有未声明脚本：安全性最高，但会破坏无声明脚本。
- 继续使用 Node 宿主：实现成本低，但无法满足沙箱要求。
