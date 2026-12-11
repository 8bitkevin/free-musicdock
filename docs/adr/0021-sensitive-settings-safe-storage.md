# ADR-0021: 敏感设置使用系统安全存储加密

- 状态: Accepted
- 日期: 2026-12-11
- 决策者: 8bitkevin

## 背景

WebDAV password 与 OpenAPI 读写 token 以 JSON 字符串明文保存在 SQLite 设置表；数据库降级路径还可能写回 JSON。公网 WebDAV 允许 HTTP，会暴露 Basic 凭据和同步内容。

## 决策

SQLite 设置存储通过注入的编解码器处理三个敏感 key：`sync.webdav.password`、`openAPI.token`、`openAPI.readToken`。Main 使用 Electron `safeStorage`，数据库只保存带 `fmd-secret:v1:` 前缀的 Base64 密文。空字符串不加密。旧明文首次读取时透明解密并立即迁移；解密失败返回空字符串，要求用户重新填写。

加密失败不阻塞同一批次的普通设置，去抖 Promise 链必须从失败中恢复。JSON 降级路径把敏感字段写为空字符串，禁止生成新的明文秘密。历史备份不由应用擅自删除。

公网 WebDAV 只接受 HTTPS；仅 `localhost`、`127.0.0.1`、`[::1]` 允许 HTTP 用于本机服务。

## 后果

- 系统钥匙串不可用时，秘密无法持久化，但普通设置仍可保存。
- 更换设备或系统钥匙串后，旧密文可能无法解密，需要重新配置秘密。
- 设置导出与同步仍不包含这些凭据。

## 备选

- 使用应用内固定密钥加密：密钥与密文同机存放，不能提供有效边界。
- 保持 HTTP：凭据与同步内容会被网络中间人读取。
