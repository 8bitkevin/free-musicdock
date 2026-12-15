# Liquid Glass 设计系统

> 视觉语言参考 [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) 的光学模型，以及 scrolltide「Inlet」的紫色玻璃质感。参考库是 React 19 + WebGL2，本项目不依赖它：用 **Chromium 原生能力**（SVG 位移滤镜折射 + 分层光照 + `linear()` 弹簧）实现同一套语言，运行在 Vue 3 + Electron 上。

## 1. 设计立场

- **玻璃只有在有结构的背景上才成立。** 主题首先是一张有景深的场景图，玻璃浮在它上面；平滑的渐变折射不出任何东西。
- **主题是场景，不是换色。** 每套主题 = 一个主色 + 一个场景（光斑构图）+ 一种明暗 scheme。
- **少而精。** 只保留五套内置主题，每套手工调校。
- **不引入 WebGL、不新增运行时依赖**，不复制参考库代码。
- **空间层次靠材质分工**：清玻璃给控件，磨砂面板给内容，更实的磨砂给弹层。

## 2. 空间层次

自下而上四层（见 `src/renderer/styles/liquid.css`）：

| 层 | 元素 | 材质 |
| --- | --- | --- |
| 1 场景 | `#fmd-scene` | 主题场景图，一切玻璃的背景 |
| 2 清玻璃 | 导航片、搜索框、播放坞、播放详情页底栏、regular 按钮 | `.fmd-glass` + `v-lens`，直接浮在场景上 |
| 3 磨砂面板 | 内容区、页面内次级侧栏、设置页 | `.fmd-content-panel` / `.fmd-subsidebar` / `.fmd-settings-panel` |
| 4 弹层 | 右键菜单、对话框、底部面板 | 面板材质再实一档，压在面板之上 |

布局尺寸：`#left` 102px（窗口 ≤ 960px 时 82px），`#toolbar` 78px，`#player` 84px，`#view` 左右各 16px。页面工具条（`.fmd-page-toolbar`）不套玻璃，直接排在场景与面板之间。

## 3. 主题 = 调色板 + 场景

### 3.1 五套内置主题

| id | 名称 | scheme | 主色 | 场景基调（top → bottom） |
| --- | --- | --- | --- | --- |
| `glass` | 晴空琉璃（默认） | light | `rgb(56, 136, 222)` | `#e3f1fc` → `#98c4ea` |
| `purple` | 紫气东来 | dark | `rgb(124, 92, 226)` | `#5d42a8` → `#1a1240` |
| `black` | 暗夜流光 | dark | `rgb(109, 140, 255)` | `#232a40` → `#0a0c15` |
| `green` | 绿意盎然 | light | `rgb(14, 159, 120)` | `#eef8f3` → `#b2dacd` |
| `orange` | 橙黄橘绿 | light | `rgb(224, 90, 43)` | `#fdf4ec` → `#f5c9b4` |

默认 `theme.id = 'glass'`。「跟随系统」的动态主题（原「道法自然」）已移除：主题只随用户选择切换。已移除的旧主题 id（含 `'auto'`）由 `resolveTheme`（`src/renderer/store/utils.ts`）按系统深浅色兜底到 `black` / `green`，用户无需迁移；`theme.lightId` / `theme.darkId` 设置键随之废弃，遗留值会被忽略。

### 3.2 场景定义

主题只提供两样东西：`--color-primary` 色阶、`--color-1000`（墨色）色阶，以及一个 `FMD.ThemeScene`（`src/common/types/theme.d.ts`）：

| 字段 | 含义 |
| --- | --- |
| `scheme` | `'dark'` / `'light'`，决定材质令牌的推导方式 |
| `top` / `mid` / `bottom` | 画布自上而下的基色，上亮下暗给出纵深 |
| `blobs` | 手工摆放的大光斑 `[cx, cy, rx, ry, 颜色, 强度]`，坐标为窗口宽高比例 |
| `glow` / `warm` / `warmShare` | 散景光点的冷色、暖色与暖色占比 |
| `bokeh` / `seed` | 散景数量与随机种子（同主题每次渲染一致） |

### 3.3 渲染（`src/renderer/core/ui/scene.ts`）

- `renderScene` 用 Canvas 2D 画成一张 **静态 JPEG**（宽 ≤ 1500px）：基色渐变 → 大光斑 → 散景 → 暗角 → 极轻抖动（压暗部色带，不叠雾）。背景保持静态：它一旦持续运动，所有磨砂面板都要逐帧重算模糊。
- 散景偏向窗口 **左缘 10%** 与 **下缘 20%**：中间总被内容面板盖住，只有浮在场景上的玻璃（导航片、播放坞）折射得到它们。导航列的光斑再压暗到 55%，太亮会让未选中的导航片看着像被悬停。
- `#fmd-scene` 下两块画面交替：新场景画在隐藏的一块上再淡入（420ms）；窗口 resize 后 240ms 防抖重画。
- `applyScene` 把 `--fmd-scene-top/mid/bottom` 写到根上供材质取色，并把场景图挂到 `--fmd-scene-image`——播放详情页这类不透出底层的整页视图复用同一张场景。
- 自定义主题带背景图时 `scene = null`（隐藏场景层、用背景图）；否则 `deriveScene`（`src/common/theme/scene.js`）按主色与明暗派生一套。

### 3.4 改主题的步骤

1. 改 `src/common/theme/createThemes.js`（主色、墨色、场景）。
2. 新增主题时在四个语言文件补 `theme_<id>`。
3. `pnpm build:theme` 重建 `src/common/theme/index.json`（主进程启动时读取，需重启）。
4. 禁止只换 `--color-primary`；改完五套主题各看一遍排行榜、设置页和播放详情页。

## 4. 材质模型

### 4.1 两种 scheme

| scheme | 原则 | 玻璃 | 选中项 | 阴影 |
| --- | --- | --- | --- | --- |
| dark | 白即「光」 | 白色叠层 | 纯白（`--fmd-hi`） | 场景底色 |
| light | 墨即「重音」 | 白色磨砂 | 墨色 | 墨色着色 |

主题不直接提供材质令牌；`glass.css` 按 scheme 从 `--fmd-accent`、`--fmd-ink`、`--fmd-scene-bottom` 推导。

### 4.2 清玻璃 `.fmd-glass`

```text
1. Backdrop    场景图
2. 折射 + 磨砂 backdrop-filter: var(--fmd-lens, blur(var(--fmd-blur))) saturate(…) brightness(…)
               有 v-lens 时边缘是一圈清晰倒角、中心磨砂；没有透镜则回退为纯模糊
3. Tint        --fmd-glass-skin（上亮下暗的渐变）
4. Light       --fmd-glass-light：顶缘回光、内描边、内侧下沿阴影、外描边、近距与远距投影
5. Rim         ::before 用 mask 挖出 1px 镜圈：定向光 conic 渐变 + 追随指针的高光弧
6. Glow        ::after 指针处的一小片柔光
7. Content     前景色文字
```

**折射链必须在元素上求值。** 不能把 `var(--fmd-lens, blur(var(--fmd-blur)))` 放进 `:root` 的令牌再引用：custom property 里的 `var()` 在声明处就已求值，元素级的 `--fmd-lens` / `--fmd-blur` 进不来，透镜会静默失效。

### 4.3 磨砂面板 `.fmd-sheet`

`--fmd-sheet-skin`（顶部一段光泽 + 场景底色半透明）+ `--fmd-sheet-frost`（`blur(40px) saturate()`）+ `--fmd-sheet-light`。面板不挂透镜；`.fmd-content-panel` / `.fmd-subsidebar` 入场时用 `fmd-panel-arrive` 轻微上浮。

### 4.4 变体

| 类 | 用途 |
| --- | --- |
| `.fmd-glass--interactive` | 可点击的玻璃：悬停提亮并以横纵异相弹簧轻微放大，按下缩到 0.955 |
| `.fmd-glass--hero` | 播放坞、播放详情页底栏：更深一档的磨砂与投影 |
| `.fmd-glass--recessed` | 搜索框、输入框：比周围更暗、带内阴影 |
| `.fmd-glass--active` / `.fmd-glass--clear` | 按下态填充 / 图片上的轻玻璃 |
| `.fmd-hi` | 「光」与「重音」：选中项、主播放按钮（暗色纯白、亮色墨色） |

### 4.5 弹层与既有控件

`Modal.vue`、`Menu.vue` 直接引用面板令牌（`--fmd-sheet-skin` / `--fmd-sheet-frost` / `--fmd-sheet-light`）；`Btn.vue` 用 `--fmd-recessed-skin` / `--fmd-recessed-light`。它们不写裸的 `blur(Npx)`，也不另造阴影栈。菜单悬停与选中态用 `--fmd-hi-skin` + `--fmd-hi-ink`；选中描边用 `--fmd-hi`——主题色描在同类底色上会糊掉。

## 5. 透镜折射（`v-lens`）

实现见 `src/renderer/core/ui/lens.ts`，在 `main.ts` 注册为全局指令。

```vue
<div v-lens="{ bevel: 22, blur: 20, dispersion: 0.16 }" class="fmd-glass fmd-glass--hero" />
```

| 选项 | 含义 | 默认 |
| --- | --- | --- |
| `bevel` | 倒角宽度（px），决定折射带多宽 | 16 |
| `blur` | 中心磨砂半径（px） | 16 |
| `dispersion` | 边缘色散强度（0–0.3），红蓝通道沿法线错开采样 | 0 |

- **每个元素一张位移贴图**：按元素尺寸与圆角（圆角矩形 SDF）生成，边缘处指向内侧，采样永远落在元素自己的范围内（`backdrop-filter` 拿不到元素以外的像素）。`ResizeObserver` 监听尺寸与圆角变化后重建。
- **滤镜链**：`SourceGraphic` → 高斯模糊 → 位移（磨砂）；贴图 B 通道是倒角蒙版，把磨砂限制在中心；未模糊的 `SourceGraphic` 位移后作为「清晰倒角」垫在磨砂之下，可选色散。
- 传 `false` 表示该元素不挂透镜（实色与 ghost 按钮变体）。

当前挂载点：

| 面 | 参数 |
| --- | --- |
| 播放坞 `PlayerDock`、播放详情页底栏 `PlayBar` | `{ bevel: 22, blur: 20, dispersion: 0.16 }` |
| 导航片 `NavBar`、`GlassSurface` | `{ bevel: 12, blur: 14 }` |
| 搜索框 `SearchInput` | `{ bevel: 10, blur: 12 }` |
| regular `GlassButton` | `{ bevel: 8, blur: 12 }` |

**折射只给单体的、常驻的玻璃**。列表行、卡片、面板不挂透镜：每个透镜都是一次独立的 backdrop 滤镜 pass。

## 6. 动效

弹簧按 ω/ζ 预采样为 `linear()`，输出是 0–1 的进度（`1` 即 100%）：

| 令牌 | 参数 | 用途 |
| --- | --- | --- |
| `--fmd-spring-press` | ω16 ζ0.60，过冲 9.5% | 按钮与图标的按压缩放 |
| `--fmd-spring-x` | ω17 ζ0.42 | 交互玻璃横向形变 |
| `--fmd-spring-y` | ω12 ζ0.34，与横向反相 | 交互玻璃纵向形变 |
| `--fmd-spring-arrive` | ω9 ζ0.62 | 面板入场 |
| `--fmd-ease` / `--fmd-ease-out` | `cubic-bezier` 标准缓动 | 颜色、阴影、镜圈滑动 |
| `--fmd-spring` | `cubic-bezier(0.2, 0.9, 0.25, 1.18)` | 开关、滑块、分段控件的轻弹簧 |

- **指针追随高光**：`initGlassPointer` 用一个全局 `pointermove` 监听把指针在玻璃内的位置写成 `--fmd-pointer-x/y`；两者与强度 `--fmd-glint` 注册为可过渡属性，镜圈高光因此是「滑」向指针（280ms）而不是跳过去。这三个属性必须 `inherits: true`——它们在 `::before/::after` 里使用，不继承的话伪元素只能拿到初始值。
- **液滴形变**：`--fmd-sx/sy` 在 `transform: scale()` 里使用，横纵用不同相位的弹簧，回弹像水滴。
- 所有动效都要有 `prefers-reduced-motion` 降级。

## 7. Design Tokens

命名前缀 `--fmd-`，定义在 `src/renderer/styles/glass.css`。

### 7.1 颜色

入口：`--fmd-accent = var(--color-primary)`，`--fmd-ink = var(--color-1000)`（主题墨色）。

| 令牌 | dark | light | 用途 |
| --- | --- | --- | --- |
| `--fmd-foreground` | 墨色 94% | 墨色 | 主文本 |
| `--fmd-muted` | 墨色 78% | 墨色 78% | 次文本、导航标签、表头 |
| `--fmd-faint` | 墨色 55% | 墨色 68% | 弱化标签 |
| `--fmd-lrc-idle` / `--fmd-lrc-on` | 墨色 55% / 墨色 | 墨色 58% / 墨色 | 歌词未唱 / 已唱 |
| `--fmd-hi` / `--fmd-hi-2` | `#fff` / `#ece7fb` | 墨色 88% / 74% 混黑 | 「光」的渐变 |
| `--fmd-hi-ink` | `#1a1330` | `#fff` | 光面上的文字 |
| `--fmd-accent-ink` | 主色 52% 混白 | 主色 35% 混墨 | 作文字用的主题色（设置页当前项、列表角标） |
| `--fmd-badge-warm` / `--fmd-badge-alt` | badge 色 60%/55% 混白 | badge 色 30% 混墨 | 音质/来源角标文字 |
| `--fmd-glass-top` / `--fmd-glass-bottom` | 白 11% / 3% | 白 66% / 36% | 清玻璃渐变 |
| `--fmd-glass-hover-top` / `bottom` | 白 19% / 6% | 白 84% / 56% | 悬停 |
| `--fmd-glass-active` / `--fmd-glass-clear` | 白 17% / 3% | 白 86% / 30% | 按下 / 轻玻璃 |
| `--fmd-rim` / `--fmd-rim-top` / `--fmd-rim-outer` | 白 13% / 40% / 透明 | 白 95% / `#fff` / 墨色 11% | 内描边 / 顶缘回光 / 外描边 |
| `--fmd-ring` | conic 定向光 | 同左，更亮 | 镜圈 |
| `--fmd-sheet` / `--fmd-sheet-sheen` | 场景底色 58% / 白 7.5% | 白 60% / 白 55% | 磨砂面板 |
| `--fmd-panel` / `--fmd-panel-hover` | `--fmd-sheet` / 白 8% | `--fmd-sheet` / 白 74% | 轻盈内容面板 |
| `--fmd-surface-solid` | 场景底色 | 墨色 5% 混白 | 降低透明度后的实底 |
| `--fmd-shadow` / `--fmd-shadow-near` | 场景底色 66% / 55% | 墨色 24% / 55% | 远距 / 近距投影 |
| `--fmd-line` / `--fmd-selection` / `--fmd-well` / `--fmd-track` / `--fmd-pill` | 白 8% / 5.5% / 3.5% / 14% / 10% | 墨色 8% / 5% / 4% / 12% / 7% | 分隔线、悬停底、凹槽、轨道、胶囊 |
| `--fmd-on` / `--fmd-destructive` / `--fmd-warm` | `#34c759` / `#ff453a` / `#f0a850` | 同左 | 语义色 |

**墨色必须取 `--color-1000`，不能取 `--color-font`。** `liquid.css` 把 `--color-font` 桥接到 `--fmd-foreground`；若 `--fmd-ink` 再读 `--color-font`，三者成环，整组文字色失效（文字回落为纯白/纯黑，层级全丢）。

### 7.2 材质参数与形状

| 令牌 | 值 | 说明 |
| --- | --- | --- |
| `--fmd-blur` | `18px` | 无透镜时的背景模糊；hero 覆盖为 `26px`，弹层为 `28px` |
| `--fmd-saturate` / `--fmd-brightness` | dark `1.65` / `1.03`，light `1.5` / `1.05` | 背景增强 |
| `--fmd-cover-blur` | `26px` | 播放坞封面色晕的雾化半径（图片滤镜，不是玻璃材质） |
| `--fmd-radius-sm` / `md` / `lg` / `pill` | `10px` / `16px` / `24px` / `999px` | 形状；支持时启用 `corner-shape: squircle` |
| `--fmd-control-sm` / `md` / `lg` | `28px` / `32px` / `40px` | 控件高度，只有这三档 |

组合令牌：`--fmd-glass-skin`、`--fmd-glass-hover-skin`、`--fmd-glass-light`、`--fmd-sheet-skin`、`--fmd-sheet-frost`、`--fmd-sheet-light`、`--fmd-recessed-skin`、`--fmd-recessed-light`、`--fmd-hi-skin`、`--fmd-hi-light`、`--fmd-accent-grad`、`--fmd-glow`。

### 7.3 由运行时写入的属性

`--fmd-scene-top/mid/bottom`、`--fmd-scene-image`（场景）、`--fmd-lens`（透镜指令）、`--fmd-pointer-x/y`、`--fmd-glint`、`--fmd-sx/sy`。组件不要直接给它们赋值。

## 8. 组件

目录 `src/renderer/components/glass/`，由 `index.ts` 统一导出。

| 组件 | Props / 事件 |
| --- | --- |
| `GlassSurface` | `as`、`variant=regular/clear/active`、`radius=sm/md/lg/pill/none`、`padding`、`interactive` |
| `GlassButton` | `variant=regular/primary/destructive/ghost`、`size=sm/md/lg`、`iconOnly`、`loading`、`disabled`、`block` |
| `GlassSwitch` | `checked` + `update:checked` |
| `GlassSlider` | `value` + `update:value`，`min/max/step` |
| `GlassInput` | `value` + `update:value`，`clearable`、`invalid`、`error` |
| `GlassSegmented` | `items` + `value` + `update:value` |
| `GlassDialog` / `GlassSheet` | `open` + `update:open`，必须 `title` 或 `aria-label` |
| `GlassMenu` | `open`、`x`、`y`、`items` |
| `ThemePreview` | 设置页的主题缩略图（按场景定义渲染） |

约定：受控组件用 `value` + `update:value`；图标用 `currentColor`；无可见文本的控件必须有 `aria-label`；组件演示页在 `#/glass-demo`。

### 8.1 音频可视化（黑胶声浪）

`common-audio-visualizer` 挂载于播放详情页与桌面歌词窗口（`z-index: -1`，垫在内容之下）。绘制约定：

- **实现**：`src/common/utils/effects/silkWave.ts`——纯函数（频段提取、平滑、线性/环形包络与细丝采样，有单测）+ 仅依赖传入 `ctx` 的 painter。Canvas 2D 加性混合（`lighter`）+ 模糊绸带体 + 细丝描边，不引入 WebGL 与运行时依赖。
- **两种形态**：详情页 `mode="ring"`——封面裁圆作唱片式旋转（9s/圈匀速、暂停惯性滑停），声浪为环绕封面的三层光环（贴外沿的镜像频谱芯针 + 环绕丝绸声浪带 + 低频柔光环），环形包络带 0.35 全环保底保证 360° 不断带，环上波数取整数保证首尾无缝闭合；桌面歌词窗口为丝带沉底的声浪带（静态 `zone`）。
- **锚定与领地**：动效装饰不进文本阅读区。锚定元素（`anchor` 选择器）每 500ms 轻量重测（封面 img 随 `musicInfo.pic` 异步出现、评论区开合都会改变几何，周期重测自愈，不依赖一次性查询或 ResizeObserver）；光环半径 = 盘径一半 ×1.06，歌词区零波形。
- **数据**：主窗口直读 AnalyserNode（`fftSize 256`）；歌词窗口沿用 `send_analyser_data_array` MessagePort 转发，契约不变，激活由数据驱动自愈（静默 1.2s 淡出并转慢轮询待命，频谱再现即恢复），不依赖一次性状态推送。
- **主题适配**：色相 = Siri 基准蓝（212°）沿色轮最短弧向主题主色偏移 22%；`scheme = light` 时 `setDim(0.42)`（歌词窗口 0.6）把波压成氛围光，避免抢歌词与内容。
- **降级**：`prefers-reduced-motion: reduce` 唱片不转、只渲染静止姿态帧、不跑 rAF；暂停时停止 rAF、唱片惯性滑停、光环由 CSS 480ms 淡出，不留冻结帧。

## 9. 使用规则

1. **玻璃必须有背景**：放在场景、封面或渐变之上。一个区域只放一层玻璃，不要嵌套。
2. **不要自己写 blur**：统一用 `.fmd-glass` / `.fmd-sheet` / 面板类，或引用 `--fmd-*-frost` 令牌；不写裸的 `blur(Npx)`，不复制阴影栈。
3. **形状来自 `--fmd-radius-*`，高度只有 `sm/md/lg`**；不用 `clip-path` 伪造圆角，不新增一次性尺寸。
4. **选中项用「光」**（`--fmd-hi-skin` + `--fmd-hi-ink`），文字保持前景色；不要用主题色文字压在同类底色上。作文字用的主题色取 `--fmd-accent-ink`。
5. **透镜只给单体常驻玻璃**，新增挂载点先量帧率。
6. **组件里不写 `dark:` 分支**：按 scheme 推导的令牌已经处理明暗，只消费 `--fmd-*`。
7. **弹层不要手动设 `z-index`**，由组件统一管理；面板内的 fixed 弹层不能被残留的 `transform` 困住（入场动画用 `backwards` 填充并收在 `transform: none`）。
8. **全局 `a:hover` 会把链接染成主题色**：玻璃上的链接（如导航片）要显式保持 `--fmd-foreground`。
9. 主题切换只改 `data-theme` 与场景，改主题必须改场景（见 §3.4）。

## 10. 可访问性与降级

- `prefers-reduced-transparency: reduce` 或 `prefers-contrast: more`：`.fmd-glass` / `.fmd-sheet` / 面板回到 `--fmd-surface-solid` 实底，移除 `backdrop-filter` 与镜圈；`primary` / `destructive` / `ghost` 按钮保留各自背景与文字对比度。
- `prefers-contrast: more` 另加一圈前景色描边。
- `prefers-reduced-motion: reduce`：取消弹簧、缩放、面板入场与镜圈过渡，只保留颜色变化。
- 键盘焦点：`outline: 2px solid var(--fmd-accent)`，不要 `outline: none`。
- 文字对比度：正文 ≥ 4.5:1，大文本 ≥ 3:1（WCAG 2.x AA）。次级文字（`--fmd-muted`/`--fmd-faint`）还要过 APCA：12–16px 的流畅文字 Lc ≥ 60，大字展示文 Lc ≥ 45——WCAG 对深底中灰文字过宽，APCA 才是感知口径。判定基准取最不利背景（悬停玻璃 = 白 19% 叠场景中部），由 `tests/unit/contrast-tokens.test.ts` 固化，改令牌必须跑 `pnpm test`。
- 命中目标 ≥ 24×24（WCAG 2.5.8）：小图标控件用热区外扩（`::after` 负 inset）保持视觉尺寸，或直接对齐 `--fmd-control-sm`（28px）。
- 小字号：常规文字最小 12px；数字类（序号、时长、计数）加 `font-variant-numeric: tabular-nums`。深色 scheme 不用 `-webkit-font-smoothing: antialiased`（笔画变细会加重浅字发灰）。

## 11. Electron 注意事项

- 「主窗口使用软件内置的圆角及阴影」（`common.transparentWindow`）只决定窗口外框样式，**不再影响玻璃材质**：系统原生窗口模式下场景与玻璃照常渲染。
- 场景是静态 JPEG，磨砂面板不会因背景运动而逐帧重算；玻璃容器使用 `contain: paint`。
- 桌面歌词窗口保持独立配置，不用本设计系统的材质。
- 截图验证时注意：完全透明或被遮挡的窗口会变成 `visibilityState: hidden`，`requestAnimationFrame` 停摆——透镜靠 rAF 挂载，过渡也会冻结。要抓真实画面，窗口需保持可见（留一条在屏幕上即可）。

## 12. 验收清单

外观：

- [ ] 所有玻璃都有可见背景，没有嵌套玻璃
- [ ] 尺寸只使用 sm/md/lg，形状只使用 `--fmd-radius-*`
- [ ] 五套主题下亮色/暗色对比度达标（`pnpm test` 的 contrast-tokens 门禁 + 截图像素抽查）
- [ ] 键盘焦点可见，命中目标 ≥ 24×24
- [ ] 常规文字 ≥ 12px，数字类带 tabular-nums

**计算样式自检**（以下每一项都曾静默失效过，截图看不出原因，必须读计算值）：

- [ ] 透镜：`getComputedStyle(el).backdropFilter` 含 `url("#fmd-lens-…")`
- [ ] 弹簧：`transitionDuration` 非全 0，`animationName` 为 `fmd-panel-arrive`
- [ ] 高光：悬停时 `::before` 的 `--fmd-glint` 为 `1`，渐变中心随指针变化
- [ ] 文字色：根元素上 `--fmd-foreground` / `--fmd-muted` / `--fmd-faint` 非空
- [ ] 面板入场结束后 `transform` 为 `none`
- [ ] squircle 角：画镜圈的伪元素（`::before`）`corner-shape` 与宿主一致——`corner-shape` 不随 `border-radius: inherit` 继承，漏掉会在圆角处脱离宿主边界，呈双框

降级与性能：

- [ ] 降低透明度 / 增强对比 / 减弱动态三种系统设置下逐一确认
- [ ] 滚动列表与掠过玻璃时帧率不掉（参考基线：Apple Silicon、120Hz 屏，9–10 个透镜满帧）
