# ADR-0026: Liquid Glass v2 采用逐元素透镜折射与场景化主题

- 状态: Accepted
- 日期: 2026-12-13
- 决策者: 8bitkevin
- 关联: 补充 ADR-0006（Liquid Glass 采用 Vue 自建组件）规划而未落地的 G3 折射

## 背景

ADR-0006 之后玻璃只有 blur + tint + 单层投影；主题只切换 `--color-primary` 色阶与少量应用变量，十五套主题视觉上"都长得一样"。视觉目标对齐 [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass)（MIT，React 19 + WebGL2 透镜引擎）：真实的边缘折射、分层光照、弹簧物理。

## 决策

- **不引入 WebGL、不新增运行时依赖**，G3 用 Chromium 原生能力实现：
  - **折射**：`backdrop-filter` 挂 SVG `feDisplacementMap` 透镜。每个玻璃元素按自身尺寸与圆角生成一张位移贴图（`v-lens` 指令，`src/renderer/core/ui/lens.ts`），边缘处采样指向内侧；贴图 B 通道兼作倒角蒙版，边缘留一圈清晰倒角、中心磨砂，可选色散。不用全文档共享的一张滤镜——共享滤镜的贴图与元素形状无关，倒角位置对不上。
  - **光照**：分层 `box-shadow` + `::before` mask 挖环镜圈 + 追随指针的高光弧；指针位置与强度用 `@property` 注册为可过渡属性，由一个全局 `pointermove` 监听写入，无逐帧 JS。
  - **动效**：弹簧按 ω/ζ 预采样为 `linear()`。
- **主题 = 调色板 + 场景**：
  - `FMD.Theme.config.scene`（`theme.d.ts`）新增可选的 `FMD.ThemeScene`：画布基色、大光斑、散景配色与明暗 scheme。内置主题手工调校，自定义主题缺省时由 `deriveScene` 按主色与明暗派生，带背景图的自定义主题不用场景。
  - 场景由渲染端画成一张静态 JPEG 铺在窗口最底层（`src/renderer/core/ui/scene.ts`），切换时交叉淡入。
  - 材质令牌不进主题：`glass.css` 按 scheme（dark / light）从主色、墨色与场景底色推导。
- **内置主题从十五套收敛为四套**：`purple`（紫气东来，默认）、`black`（暗夜流光）、`green`（绿意盎然）、`orange`（橙黄橘绿）。默认 `theme.id` 改为 `purple`，「跟随系统」的暗色主题改为 `purple`；移除一月自动切换"新年快乐"皮肤的逻辑。旧主题 id 不做迁移，由 `resolveTheme` 兜底到 `black` / `green`。
- **玻璃与窗口模式解耦**：移除 `html.disableTransparent` 下强制不透明的规则。`common.transparentWindow` 只决定窗口外框（内置圆角阴影 / 系统原生样式），玻璃材质在两种模式下一致。

## 后果

- 折射成为逐元素、逐帧的合成开销。实测（Apple Silicon、120Hz 屏、1202×776）：同屏 9–10 个透镜时，列表滚动与掠过悬停均保持 120fps、无掉帧，与关闭透镜无差别。Windows 核显未测，是遗留风险。透镜只挂在导航片、搜索框、播放坞、播放详情页底栏与 regular 按钮上，列表与面板不挂。
- 主题切换成为整窗氛围切换；新增主题必须提供场景并重建 `index.json`（`docs/design-system.md` §3.4）。
- 主题数据契约变化：`config.scene` 为可选键，旧的自定义主题数据无需迁移。
- 这套实现依赖若干容易被静默写错的 CSS 约定（根令牌提前求值、`linear()` 输出范围、`@property` 继承、自定义属性成环），`docs/design-system.md` §12 把对应计算样式检查列入验收清单。

## 备选

- 移植参考库的 WebGL2 引擎：与 Vue 3 / DOM 架构不兼容，且违背"不引入 WebGL"的边界。
- 全文档共享一张折射滤镜：贴图无法贴合每个元素的圆角与尺寸，倒角错位。
- 保留多套只换色的主题：视觉目标不达标（本次需求）。
