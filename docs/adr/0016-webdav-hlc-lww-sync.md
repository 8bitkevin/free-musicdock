# ADR-0016: WebDAV 同步采用 HLC/LWW 与设备文件

- 状态: Accepted
- 日期: 2026-12-10
- 决策者: 8bitkevin

## 背景

多台设备需要在自有 WebDAV 上交换数据，并在冲突时给出可诊断结果。远端只提供文件读写，不提供合并语义，因此需要客户端定义定序与冲突解决。

## 决策

- 远端布局固定为 `<root>/devices/<deviceId>.json`，每台设备只写自己的文件；对端通过 `PROPFIND Depth: 1` 发现，不依赖集中索引，避免并发写同一文件。
- 设备文件格式带 `version: 1`、`deviceId`、`updatedAt` 与 `ops`。传输层只负责读写文件，合并语义在 Domain 层完成。
- 合并使用 HLC 定序、LWW 决胜；同 HLC 时按节点 id 决胜。检测到的冲突写入 `sync_conflict` 表，由设置页诊断分区展示。
- 首批同步实体为：
  - `setting`：`entityId` 为设置键，payload 为 `{ value }`。
  - `list`：`entityId` 为用户列表 id 或 `love`，payload 为 `{ info, musics, position }`。
- 设置采用显式范围：只同步 `common.`、`player.`、`playDetail.`、`desktopLyric.`、`list.`、`download.`、`search.`、`theme.`，并排除凭据、本机路径、输出设备、音量、窗口坐标与内部同步/诊断设置。
- 本地已应用状态写入 `webdav-sync-state.json`；重启后先恢复该状态再与服务端对账，避免把未变化的设置与列表重复上传。
- 同步在启用后每 60 秒自动执行一次，同时提供“立即同步”入口；远端变更以 LWW 胜者写回本地设置与列表。

## 后果

- 设备之间无需公网服务端，只要一个 WebDAV 目录即可同步设置与我的列表。
- 列表以整表快照同步，单列表内歌曲很多时流量高于字段级增量；后续可按音乐粒度拆分实体。
- WebDAV 密码当前保存在本地设置库中，后续使用 Electron `safeStorage` 加密。
- 同步范围是白名单，新增设置键默认不同步，需要显式评估后加入。

## 备选

- 复用 v1 server/client 快照协议：需要用户运行服务端，且与 WebDAV 文件模型不匹配。
- 引入 CRDT 做字段级合并：实现与调试成本高，当前设置/列表规模用 LWW 已足够。
- 远端集中索引文件：多设备并发写同一文件时容易互相覆盖，故改为每设备一个文件。
