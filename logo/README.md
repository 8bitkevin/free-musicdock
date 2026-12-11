# Free MusicDock 角色 Logo ·「小泊」

## 角色概念

**小泊，Free MusicDock 的领航员。**

她做的事很具体：把来自不同地方的音乐，引进同一个码头。因此形象不是泛泛的"音乐少女"，而是一个清爽、聪明、有一点酷的独立音乐电台领航员。

### 识别锚点

- **深青黑齐颈短发**：主色与 Dock 的夜间港口气质一致
- **左侧稍长刘海**：非对称轮廓，缩小后仍能辨认
- **琥珀色眼睛**：温暖、专注，与冷色头发形成记忆点
- **颈挂耳机 + 信号红细环**：直接说明音乐属性，红色只出现在固定部位
- **白色立领夹克**：干练、行动感，避免传统萌系偶像服装
- **红色泊位发夹**：把 "Dock / 停泊" 变成可见身份细节

角色为原创设计，不使用哔哩哔哩的双马尾、服装、五官或其它专属组合。

## 文件

| 文件 | 用途 |
| --- | --- |
| `xiaobo.png` | 透明底角色母版（1536×1536） |
| `xiaobo-icon.png` | 方形应用图标母版（1536×1536） |
| `free-musicdock-mark.svg` | 角色独立标志（内嵌透明 PNG） |
| `free-musicdock-icon.svg` | 应用图标（内嵌 PNG） |
| `free-musicdock-logo-horizontal.svg` | 横版角色 + 字标组合 |
| `free-musicdock-logo-horizontal-dark.svg` | 横版组合深色版 |
| `free-musicdock-wordmark.svg` | 纯字标 |
| `png/icon-*.png` | 16–1024 应用图标 |
| `png/mark-*.png` | 角色独立标志 |
| `png/logo-horizontal*.png` | 横版组合 |
| `brand-sheet.png` | 品牌展示稿 |
| `build/` | 生成脚本与展示稿 HTML |

> 说明：角色本体为 AI 生成的位图母版；SVG 中的文字已转曲，角色图像以 Base64 内嵌，因此 SVG 可独立打开，但角色部分不是可编辑矢量路径。

## 色值

| 名称 | 色值 | 用途 |
| --- | --- | --- |
| Ink | `#171C23` | 主文字、图标底 |
| Signal Red | `#FF4438` | 发夹、耳机红环 |
| Slate | `#6E7681` | 横版次要文字 "Free" |
| Paper | `#FFFFFF` | 服装、反白文字 |

## 使用规范

- **最小尺寸**：应用图标 16px；横版组合宽度不小于 160px
- **安全边距**：头像四周保留至少 1/16 的呼吸空间
- **背景**：主图标为墨黑底；深色界面可直接使用，浅色界面使用横版组合
- **禁止**：改变发型、眼睛颜色、耳机结构、发夹位置；拉伸角色；给角色加渐变或厚重描边

## 复现

```bash
cd logo/build
python3 build_assets.py   # 生成 SVG（依赖 fonttools、uharfbuzz）
python3 render_all.py     # 输出横版 PNG；图标由母版直接缩放
```

## 应用图标

`resources/icons/` 下的 `.png` / `.icns` / `.ico` 均由 `png/icon-1024.png` 生成（`sips` 缩放、`iconutil` 打 icns、PNG 内嵌 ico），打包时由 electron-builder 写入 macOS / Windows 产物。替换母版后需重新生成并重打包。

