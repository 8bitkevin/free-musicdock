# 安全模型

## 1. 资产与信任边界

| 资产 | 风险来源 | 目标 |
| --- | --- | --- |
| 本机文件系统 | 远程歌词/封面/歌单元数据、自定义源脚本 | 渲染层无 Node 能力 |
| 播放控制 | 局域网设备、任意网页 | OpenAPI 默认本机 + token |
| 用户数据 | 恶意同步服务、损坏的 JSON | 迁移事务 + 备份 + 只读模式 |
| 更新链路 | 第三方更新源 | 只信自有仓库与签名产物 |
| 凭据 | 发布 token、同步密钥 | 系统安全存储密文入库、不明文落盘、不进日志 |

## 2. 窗口与接口安全

### 2.1 渲染进程隔离

主窗口与桌面歌词窗口均启用 `contextIsolation: true`、`webSecurity: true`、`sandbox: true`，并关闭 `nodeIntegration`。主窗口使用按域划分的 preload；歌词窗口使用独立的窄 preload，只放行歌词与主题 IPC。生产页面不启用 Node Integration，也不保留内联脚本。

目标配置：

```ts
webPreferences: {
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  sandbox: true,
  webSecurity: true,
  preload: path.join(__dirname, '../preload/index.js'),
}
```

验收：

- 渲染层 `window.require`、`process` 不可用。
- 所有文件/数据库/网络调用经 preload 窄 API。
- `webSecurity` 开启后歌词/封面通过协议白名单或本地代理加载。

### 2.2 OpenAPI 无鉴权

当前：默认关闭；启用时生成读写 token（scope `read` + `control`）与只读 token（scope `read`），存于设置；所有请求要求 `Authorization: Bearer <token>`（SSE 可用 `?token=`）；控制接口只接受 `POST` 并支持 `requestId` 幂等；限流 120 次/分钟/来源；CORS 仅允许 `localhost` / `127.0.0.1` 来源；默认只绑 `127.0.0.1`，开启局域网仍强制 token；关闭服务时销毁连接并释放端口。

目标：保持上述约束，补充可配置来源白名单、token 撤销列表与更细的错误码。

- 默认关闭；启用时生成读写/只读 token，UI 可查看、复制与重新生成。
- 默认只绑 `127.0.0.1`；开启局域网仍强制 token。
- `Authorization: Bearer <token>`；scope：`read` / `control`。
- 控制接口使用 `POST`，带 `requestId`，幂等；读接口使用 `GET`。
- CORS 白名单（`localhost` / `127.0.0.1`），不使用 `*`。
- 待补：SSE 连接上限、心跳、背压；可配置来源白名单与 token 撤销列表。

验收：

- 无 token 请求返回 401。
- 非白名单 Origin 不带 CORS 头。
- 关闭功能后端口释放。

### 2.3 本地取流服务

当前：仅绑定 `127.0.0.1`，默认使用随机空闲端口；Main 为每次启动生成随机 Bearer token 与实例 ID，渲染层只通过 `health` / `url` 窄 IPC 调用，无法读取凭据。健康检查同时校验 token 和实例 ID，拒绝带浏览器 `Origin` 的请求，不返回 CORS 放行头，并限制 120 次/分钟/来源。客户端断连、取消和超时会中止上游搜索、取址与音频探测；日志不记录歌曲、歌手、查询、token 或 Cookie。手动复用仅支持显式配置相同凭据和实例 ID 的实例。平台返回限流提示时，该音源进入 10 分钟冷却并被后续请求跳过；同一歌曲的失败结果缓存 60 秒；单次请求限制候选数量与取址次数，避免短时间重复请求触发平台封禁。

### 2.4 自定义源脚本

当前：宿主 `sandbox: true` + `contextIsolation: true` + `nodeIntegration: false`；preload 为单文件构建，不持有 `needle/tunnel/zlib/crypto`。脚本头支持 `@network` 域名声明，声明后严格白名单（空声明禁止联网），未声明域名的脚本按兼容策略放行；新导入脚本保存 sha256 `checksum` 并在加载前校验。所有网络请求转发到 Main 统一网络层，限制协议、响应大小、超时、域名与限额（120 次/分钟、并发 8）。

目标：补充 `formData`、脚本内存/运行时长限额、安装时权限展示与签名校验。

- 独立沙箱窗口：`sandbox: true` + `contextIsolation: true` + `nodeIntegration: false`。
- manifest 声明：`permissions.network` 域名白名单、`lyric`/`pic` 能力、版本、校验和。
- 所有网络请求转发到 Main 统一网络层，限制域名、协议、响应大小、超时、并发。
- 脚本超时、内存、请求数限额；连续失败自动停用。
- 安装时展示权限，支持签名/哈希校验与回滚。

验收：

- 未声明域名请求被拒绝。
- 超时/超限请求被终止并记录。
- 禁用源后不再创建隐藏窗口。

### 2.5 外部内容注入

- 歌词、封面、歌单元数据均视为不可信输入。
- 禁止把外部字符串拼进 `loadURL` query；主题等结构化数据用 `webContents.send` 传递。
- 下载文件名必须经 `path.basename` + 非法字符替换，禁止 `../`。
- 图片/音频 URL 限制协议为 `https:`/`http:`/`app:`，并做大小与类型校验。

### 2.6 渲染层文件能力

当前：preload 暴露 `exists` / `readTextFile` / `mkdir` / `remove` / `copyFile` / `moveFile`。除 `exists` 外，所有操作在主进程执行前经过路径白名单：应用数据目录、下载目录、音乐目录，以及本次会话中用户通过系统打开/保存对话框选择的路径；`copy` / `move` 要求源与目标都通过校验。白名单统一解析符号链接，目标不存在时解析最近的已存在祖先，拒绝 `..` 与链接逃逸。`exists` 只返回布尔值，不受路径限制，以保证任意目录下的本地音乐库可用。

目标：如需访问新的目录，必须由用户通过系统对话框授权，或在白名单中显式新增应用管理的根目录。

## 3. CSP 与导航

生产环境 CSP 至少：

```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https: http:;
media-src 'self' blob: https: http:;
font-src 'self' data:;
connect-src 'self' ws: wss: https: http:;
worker-src 'self' blob:;
frame-src 'none';
object-src 'none';
base-uri 'self';
```

要求：

- 禁止 `unsafe-eval`。
- `will-navigate` / `will-redirect` 只允许开发服务器与 `dist` 内应用页面；`setWindowOpenHandler` 拒绝新窗口。
- 外部 http(s) 链接统一走 `shell.openExternal` 并做协议校验。

## 4. 更新与发布

- 只从 `8bitkevin/free-musicdock` 的 Release 与 `publish/version.json` 获取版本。
- Windows 代码签名、macOS notarize；更新包校验哈希/签名。
- 发布 workflow 绑定 `release` environment，需人工审批。
- 保留上一版本安装包；更新失败可回滚。
- 不采集歌词、歌名、文件路径等隐私数据；崩溃上报默认关闭。

## 5. 安全检查清单

- [x] 主窗口与桌面歌词窗口四项安全开关符合目标配置
- [x] 主窗口 preload 按域暴露能力，歌词 preload 只放行歌词与主题 IPC
- [x] 所有 IPC 有 schema 与发送方校验
- [x] 渲染层文件操作限制在白名单目录或用户授权路径
- [x] 切歌、停止与搜索超时会真正中止底层请求
- [x] OpenAPI 默认关闭、默认本机、启用需 token
- [x] 生产 CSP 与导航白名单生效，无 `unsafe-eval`
- [x] 自定义源有 manifest、权限、限额、校验和
- [x] 本地取流服务有实例 token、Origin 拒绝、限流与日志脱敏
- [ ] 外部 URL/文件名/主题数据经过校验与转义
- [ ] 日志脱敏，无 token/密钥/完整路径
- [ ] 更新源只指向自有仓库
- [ ] 发布环境需人工审批
