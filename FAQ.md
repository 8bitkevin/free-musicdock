# Free MusicDock 常见问题

## 数据存储在哪里？

- macOS：`~/Library/Application Support/free-musicdock`
- Windows：`%APPDATA%/free-musicdock`

业务数据位于上述目录下的 `Data` 文件夹，其中 `free-musicdock.db` 是歌单、播放历史、下载记录等数据的主数据库。

## 为什么搜索能搜到歌，但播放失败？

搜索、歌单与排行榜数据来自各音乐平台的公开接口；播放链接由“自定义源”提供。请先在「设置 → 自定义源」中安装并启用可用的源。

## 如何切换音源？

在「设置 → 基本设置 → 音源」中选择默认音源；播放失败时可在播放详情页手动切换同曲的其他音源。

## 播放需要导入自定义源脚本吗？

不需要。应用内置「本地取流服务」源，直接调用本机的 `http://127.0.0.1:3527`，无需导入脚本。

先启动本地取流服务：

```bash
cd tools/local-music-api
npm install
npm start
```

需要原生 QQ 取流时，把 QQ 音乐登录 Cookie 传给服务：

```bash
FMD_QQ_COOKIE='uin=你的QQ号; qqmusic_key=你的key' npm start
```

然后在「设置 → 基本设置 → 音源」选择「本地取流服务」。当前实测：酷我、网易云（有版权的歌曲）、酷狗可用；QQ 音乐需要设置 `FMD_QQ_COOKIE` 环境变量后启用原生取流；咪咕当前无可用接口，会自动回退到其它平台。设置页的「音源健康」会显示实际状态。

## 如何导入歌单？

在歌单页面使用「打开歌单」功能，粘贴歌单链接即可。部分平台需要登录或存在地区限制，无法打开时请更换分享方式。

## Scheme URL 怎么用？

协议前缀为 `freemusicdock://`。

```text
freemusicdock://music/play?data=<URL 编码后的 JSON>
freemusicdock://music/search/<URL 编码后的关键词>
freemusicdock://songlist/open?data=<URL 编码后的 JSON>
```

参数需要先经过 URL 编码。

## 开放 API 怎么用？

在「设置 → 开放 API」中启用后，应用会监听 `127.0.0.1` 上的本地 HTTP 服务，提供播放状态、歌词与控制接口。开启局域网访问前请确认网络环境可信。

## 桌面歌词不显示怎么办？

1. 确认「设置 → 桌面歌词」已启用。
2. 检查是否被系统全屏应用或专注模式遮挡。

## 同步服务怎么部署？

同步服务是独立项目，可部署在自有服务器上。客户端在「设置 → 数据同步」中填写服务地址与认证信息即可。

## 构建失败怎么办？

- 确认 Node.js 版本为 22 及以上。
- 原生模块（`better-sqlite3`、`font-list`）需要与 Electron ABI 匹配，必要时重新执行 `pnpm install`。
- Windows 下构建 NSIS 安装包需要系统已安装相关构建工具。

## 支持 Windows 7 吗？

不支持。当前版本仅支持 Windows 10 及以上。

## 如何反馈问题？

请到 [Issues](https://github.com/8bitkevin/free-musicdock/issues) 提交，并附上版本号、操作系统版本、复现步骤与相关日志。
