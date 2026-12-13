<p align="center"><img width="200" src="./logo/png/icon-256.png" alt="Free MusicDock logo"></p>

<h1 align="center">Free MusicDock</h1>

<p align="center">
  <a href="https://github.com/8bitkevin/free-musicdock/releases"><img src="https://img.shields.io/github/release/8bitkevin/free-musicdock" alt="Release version"></a>
  <a href="https://github.com/8bitkevin/free-musicdock/actions/workflows/release.yml"><img src="https://github.com/8bitkevin/free-musicdock/workflows/Build/badge.svg" alt="Build status"></a>
  <a href="https://github.com/8bitkevin/free-musicdock/blob/master/LICENSE"><img src="https://img.shields.io/github/license/8bitkevin/free-musicdock" alt="License"></a>
</p>

<p align="center">一个基于 Electron 与 Vue 的免费音乐聚合播放器</p>

## 功能

- 多音源搜索、歌单与排行榜聚合
- 播放队列、稍后播放、历史与播放列表管理
- 歌词解析与桌面歌词、状态栏歌词
- 均衡器、混响、变速不变调
- 本地音乐、下载、收藏与歌单管理
- 数据同步、Scheme URL 与本地开放 API
- 自定义源扩展

## 平台

- Windows 10 及以上（x64 / arm64）
- macOS（Intel / Apple Silicon）

## 下载与安装

从 [Releases](https://github.com/8bitkevin/free-musicdock/releases) 下载对应平台的安装包：

- Windows：`*-Setup.exe` 安装版或 `*-green.7z` 免安装版（SmartScreen 提示时选「仍要运行」）
- macOS：Intel 选 `x64.dmg`，Apple Silicon 选 `arm64.dmg`

### macOS 提示「已损坏，无法打开」？

当前 Release 为**未签名、未公证**的预览构建，macOS Gatekeeper 会把带隔离属性的应用直接报「已损坏」。把下面的命令整段复制到「终端」执行即可（以 0.3.0 为例，其他版本替换数字）：

```bash
# 1. 挂载并安装（若已手动拖入 /Applications 可跳过前三行）
hdiutil attach ~/Downloads/FreeMusicDock-0.3.0-arm64.dmg -nobrowse
cp -R "/Volumes/Free MusicDock v0.3.0/FreeMusicDock.app" /Applications/
hdiutil detach "/Volumes/Free MusicDock v0.3.0"

# 2. 移除 Gatekeeper 隔离属性（关键一步）
xattr -dr com.apple.quarantine /Applications/FreeMusicDock.app

# 3. 打开
open -a FreeMusicDock
```

正式签名与公证待 Developer ID 凭据就绪后接入，届时不再需要这一步。

## 技术栈

- Electron 43
- Vue 3 + Vue Router
- TypeScript
- electron-vite 6
- better-sqlite3

## 开发文档

开发与设计以文档为准，入口见 [AGENTS.md](./AGENTS.md)：

- [文档索引](./docs/README.md)
- [目标架构](./docs/architecture.md)
- [路线图](./docs/roadmap.md)
- [工程规范与质量门禁](./docs/engineering.md)
- [安全模型](./docs/security.md)
- [数据与 IPC](./docs/data-ipc.md)
- [播放核心](./docs/playback.md)
- [多音源 Provider](./docs/providers.md)
- [Liquid Glass 设计系统](./docs/design-system.md)
- [任务卡](./docs/tasks.md)

## 开发

需要 Node.js 22 及以上版本。

```bash
pnpm install
pnpm dev
```

## 构建

```bash
# 构建全部源码
pnpm build

# 按平台打包
pnpm pack:win
pnpm pack:mac
```

源码产物输出到 `dist/`，安装包输出到 `build/`。

## 数据存储目录

- macOS：`~/Library/Application Support/free-musicdock`
- Windows：`%APPDATA%/free-musicdock`

业务数据位于上述目录下的 `Data` 文件夹。

在 Windows 平台上，若程序文件夹中存在 `portable` 文件夹，则会自动使用该文件夹作为数据目录。

## Scheme URL

应用注册的协议为 `freemusicdock://`。

示例：

```text
freemusicdock://music/play?data=<URL 编码后的 JSON>
freemusicdock://music/search/<URL 编码后的关键词>
```

详细参数与用法见 [FAQ](./FAQ.md)。

## 开放 API

在设置中启用后，会在本机启动一个 HTTP 服务，供第三方程序读取播放状态与控制播放。默认仅监听 `127.0.0.1`。

## 更新

应用只从本仓库的 Release 与 `publish/version.json` 获取版本信息，不依赖任何第三方更新源。

## 贡献

欢迎提交 Issue 与 PR。提交 PR 前建议先创建 Issue 说明背景与方案，避免重复工作。

- 开发分支：`master`
- 提交前请确保 `pnpm lint`、`pnpm typecheck` 与 `pnpm build` 通过

## 项目协议

本项目基于 [Apache License 2.0](./LICENSE) 许可证发行。以下协议是对于 Apache License 2.0 的补充，如有冲突，以以下协议为准。

---

*词语约定：本协议中的“本项目”指 Free MusicDock 桌面版项目；“使用者”指签署本协议的使用者；“官方音乐平台”指对本项目内置的包括酷我、酷狗、咪咕等音乐源的官方平台统称；“版权数据”指包括但不限于图像、音频、名字等在内的他人拥有所属版权的数据。*

### 一、数据来源

1.1 本项目的各官方平台在线数据来源原理是从其公开服务器中拉取数据（与未登录状态在官方平台 APP 获取的数据相同），经过对数据简单地筛选与合并后进行展示，因此本项目不对数据的合法性、准确性负责。

1.2 本项目本身不托管、不存储任何音频数据，也没有绕过官方平台鉴权获取音频的能力。播放时使用的在线音频地址来自两类来源：软件内置的本地取流服务，以及使用者自行安装的“自定义源”。无论哪类来源，本项目所做的只是将希望播放的歌曲名、艺术家等信息传递给该来源，若来源返回了一个链接，则本项目将认为这就是该歌曲的音频数据而进行使用，至于这是不是正确的音频数据本项目无法校验其准确性，所以使用本项目的过程中可能会出现希望播放的音频与实际播放的音频不对应或者无法播放的问题。

1.3 本项目的非官方平台数据（例如“我的列表”内列表）来自使用者本地系统或者使用者连接的同步服务，本项目不对这些数据的合法性、准确性负责。

### 二、版权数据

2.1 使用本项目的过程中可能会产生版权数据。对于这些版权数据，本项目不拥有它们的所有权。为了避免侵权，使用者务必在 **24 小时内** 清除使用本项目的过程中所产生的版权数据。

### 三、音乐平台别名

3.1 本项目内的官方音乐平台别名为本项目内对官方音乐平台的一个称呼，不包含恶意。如果官方音乐平台觉得不妥，可联系本项目更改或移除。

### 四、资源使用

4.1 本项目内使用的部分包括但不限于字体、图片等资源来源于互联网。如果出现侵权可联系本项目移除。

### 五、免责声明

5.1 由于使用本项目产生的包括由于本协议或由于使用或无法使用本项目而引起的任何性质的任何直接、间接、特殊、偶然或结果性损害（包括但不限于因商誉损失、停工、计算机故障或故障引起的损害赔偿，或任何及所有其他商业损害或损失）由使用者负责。

### 六、使用限制

6.1 本项目完全免费，且开源发布于 GitHub 面向全世界人用作对技术的学习交流。本项目不对项目内的技术可能存在违反当地法律法规的行为作保证。

6.2 **禁止在违反当地法律法规的情况下使用本项目。** 对于使用者在明知或不知当地法律法规不允许的情况下使用本项目所造成的任何违法违规行为由使用者承担，本项目不承担由此造成的任何直接、间接、特殊、偶然或结果性责任。

### 七、版权保护

7.1 音乐平台不易，请尊重版权，支持正版。

### 八、非商业性质

8.1 本项目仅用于对技术可行性的探索及研究，不接受任何商业（包括但不限于广告等）合作及捐赠。

### 九、接受协议

9.1 若你使用了本项目，即代表你接受本协议。

---

若对此有疑问请提交 Issue。
