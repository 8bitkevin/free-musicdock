# Liquid Glass 设计系统

> 设计参考：[bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass)。参考库使用 React 19 与 WebGL2，本项目不直接依赖它；我们保留 Vue 3 + Electron 架构，以 CSS、Vue 组件和指针交互实现同一类镜面、透镜与弹簧语言。

## 1. 为什么不直接引入参考库

- 参考组件依赖 React，本项目是 Vue 3，直接引入会同时增加框架与渲染成本。
- WebGL 折射不适合铺满整个桌面应用；列表、设置和虚拟滚动区域优先保持清晰与稳定。
- 我们需要控制 Electron 透明窗口、性能降级与本地字体，封装层必须自己掌握。
- 结论：**借鉴镜面高光、移动透镜、液态形变与可访问性规则，自建 Vue 组件和全局材质，不新增 React、Tailwind、WebGL 或运行时依赖**。

## 2. 材质模型

Liquid Glass 不是单一 `backdrop-filter`，而是六层叠加：

```text
1. Backdrop   封面色、极光渐变与细腻纹理
2. Tint       半透明底色（--fmd-glass-fill）
3. Frost      backdrop-filter: blur + brightness + saturate
4. Rim        内描边 + 顶部镜面高光 + 底部阴影
5. Refraction 随指针移动的高光、分段控件的移动透镜
6. Content    文本/图标，使用 foreground/muted 保证对比度
```

关键规则：

- **玻璃必须有背景**。应用外壳使用低饱和极光；内容面板保持轻盈，不叠加整屏模糊。
- **不要嵌套玻璃**。一个区域只允许一层玻璃；透镜是装饰层而不是新的玻璃面板。
- **页面工具条不套外层玻璃**。搜索、下载和歌单筛选直接排列分段控件，用间距与对齐建立秩序，不能再给整行添加描边、模糊或投影。
- **侧栏属于内容面板**。使用 `--fmd-panel` 和留白分层，不使用玻璃材质；内容分组优先靠背景明暗区分，不重复描边。
- **每个区域只保留一个主行动**。面板内优先使用 regular/ghost 按钮，避免多个 primary 按钮争抢视觉焦点。
- **形状来自 `border-radius` tokens**，不要用 `clip-path` 伪造，也不新增一次性圆角值。
- **不要手动改控件高度**。尺寸只有 `sm=28`、`md=32`、`lg=40`； Dock、封面和导航等结构尺寸不属于控件 token。
- **不要自己写 blur**。统一使用 `.fmd-glass` / `GlassSurface`；弹层仅可覆盖 `--fmd-blur`。
- **降级不能破坏语义色**。降低透明效果只移除模糊和高光，primary/destructive/ghost 按钮必须保留各自背景与文字对比度。

## 3. Design Tokens

命名前缀 `--fmd-`，挂在 `:root` 与 `[data-theme="dark"]`。

### 3.1 颜色

| Token | Light | Dark | 用途 |
| --- | --- | --- | --- |
| `--fmd-glass-fill` | `rgb(255 255 255 / .58)` | `rgb(27 29 44 / .64)` | 常规玻璃 |
| `--fmd-glass-clear` | `rgb(255 255 255 / .16)` | `rgb(255 255 255 / .09)` | 图片/视频上的 clear 玻璃 |
| `--fmd-glass-active` | `rgb(255 255 255 / .78)` | `rgb(54 56 76 / .76)` | 聚焦/选中 |
| `--fmd-surface-solid` | `#f5f5f7` | `#1c1c1e` | 降低透明效果后的不透明底色 |
| `--fmd-edge` | `rgb(255 255 255 / .72)` | `rgb(255 255 255 / .2)` | 镜面内描边 |
| `--fmd-edge-dark` | `rgb(30 41 59 / .09)` | `rgb(0 0 0 / .28)` | 次级边缘与分隔线 |
| `--fmd-shadow` | `rgb(38 45 78 / .13)` | `rgb(0 0 0 / .42)` | 投影 |
| `--fmd-foreground` | `rgb(24 27 42 / .94)` | `rgb(248 249 255 / .96)` | 主文本 |
| `--fmd-muted` | `rgb(53 58 78 / .76)` | `rgb(220 223 241 / .68)` | 次文本 |
| `--fmd-accent` | `var(--color-primary, #7367f0)` | 同左 | 跟随应用主题的主行动色 |
| `--fmd-on` | `#34c759` | `#30d158` | 开关开启 |
| `--fmd-destructive` | `#ff383c` | `#ff4245` | 危险操作 |
| `--fmd-selection` | `rgb(24 27 42 / .08)` | `rgb(255 255 255 / .09)` | 列表悬停、分段选中 |
| `--fmd-panel` | `rgb(255 255 255 / .34)` | `rgb(19 21 34 / .46)` | 轻盈内容面板 |
| `--fmd-panel-hover` | `rgb(255 255 255 / .52)` | `rgb(38 40 58 / .6)` | 卡片与设置分组悬浮 |
| `--fmd-app-bg` | `#edf0f7` | `#0d0f19` | 应用背景 |
| `--fmd-aurora-a/b/c` | 主题紫、青、粉 | `#6557c8`、`#246b84`、`#693c64` | 低饱和环境极光 |

### 3.2 材质参数

| Token | 默认 | 说明 |
| --- | --- | --- |
| `--fmd-blur` | `22px` | 背景模糊半径；弹层为 28px |
| `--fmd-saturate` | `1.65` | 饱和度增强 |
| `--fmd-brightness` | `1.04` | 亮度增强 |
| `--fmd-rim-shine` | `0.65` | 顶部镜面高光强度 |
| `--fmd-radius-sm` | `10px` | 小控件、列表项 |
| `--fmd-radius-md` | `16px` | 卡片、封面、按钮 |
| `--fmd-radius-lg` | `24px` | 面板、Dock、弹层 |
| `--fmd-radius-pill` | `999px` | 胶囊按钮与分段控件 |
| `--fmd-ease` | `cubic-bezier(.22,.68,0,1.01)` | 标准缓动 |
| `--fmd-spring` | `cubic-bezier(.2,.9,.25,1.18)` | 按压缩放与移动透镜 |

### 3.3 尺寸

| 尺寸 | 高度 | 使用 |
| --- | --- | --- |
| `sm` | 28px | 紧凑工具栏 |
| `md` | 32px | 默认 |
| `lg` | 40px | 主操作 |

## 4. 基础 CSS

```css
.fmd-glass {
  position: relative;
  border-radius: var(--fmd-radius-md);
  background-color: var(--fmd-glass-fill);
  -webkit-backdrop-filter: blur(var(--fmd-blur)) brightness(var(--fmd-brightness)) saturate(var(--fmd-saturate));
  backdrop-filter: blur(var(--fmd-blur)) brightness(var(--fmd-brightness)) saturate(var(--fmd-saturate));
  box-shadow:
    inset 0 0 0 1px var(--fmd-edge),
    inset 0 1px 0 rgb(255 255 255 / var(--fmd-rim-shine)),
    0 10px 30px var(--fmd-shadow);
}
```

`@supports (corner-shape: squircle)` 时启用 squircle：

```css
@supports (corner-shape: squircle) {
  .fmd-glass { corner-shape: squircle; }
}
```

## 5. Vue 组件

目录：`src/renderer/components/glass/`

| 组件 | 说明 |
| --- | --- |
| `GlassSurface.vue` | 基础玻璃容器；props: `variant`, `radius`, `interactive`, `tint` |
| `GlassButton.vue` | `variant=regular/primary/destructive/ghost`，`size`，`loading`，`iconOnly` |
| `GlassIconButton.vue` | 必须传 `aria-label` |
| `GlassToolbar.vue` | 一组按钮共享一层玻璃 |
| `GlassSwitch.vue` | `checked` + `update:checked` |
| `GlassSlider.vue` | `value` + `update:value` |
| `GlassSegmented.vue` | `items` + `value` |
| `GlassInput.vue` | `value` + `update:value`，支持 prefix/suffix/clear |
| `GlassMenu.vue` | 右键/“…”菜单 |
| `GlassDialog.vue` | 确认/警告，必须 `title` |
| `GlassSheet.vue` | 底部/侧边面板，必须 `title` 或 `aria-label` |
| `GlassProgress.vue` | 进度条 |

API 约定：

- 受控组件使用 `value` + `update:value`，不要 `change` 事件。
- 尺寸只允许 `sm|md|lg`。
- 图标用 `currentColor`，组件负责尺寸与颜色。
- 所有无可见文本的控件必须有 `aria-label`。

## 6. 使用规则

1. 玻璃必须放在封面、视频、渐变或滚动内容之上。
2. 一个区域只放一层玻璃；不要把 Button 包进 GlassSurface。
3. 正文使用 regular 玻璃；clear 玻璃只用于图片/视频上的短粗文本。
4. 弹层不要手动设置 `z-index`，由组件统一管理。
5. 列表滚动到工具栏下方时，用 `GlassToolbar` + 渐隐遮罩，不手写 blur。
6. 主题切换只改 `data-theme`，不要在组件内写 `dark:` 分支；启动时也要根据所选主题的 `isDark` 初始化，而不是只看系统深浅色。
7. 应用外壳固定为 102px 图标加文字导航、78px 顶部栏和 84px 悬浮播放 Dock；窄窗口降级为 82px 导航。
8. `liquid.css` 统一管理背景、内容面板、列表、设置与弹层；页面只处理自己的布局，不重复定义应用级材质。
9. 搜索、下载和歌单工具栏使用 `GlassSegmented` 的真实移动透镜，工具条本身透明且无外层玻璃；播放 Dock 复用 `PlayerDock`，三种进度设置只改变 `variant`。
10. 基础玻璃只保留一条材质分界线、顶部高光和单层投影，禁止再叠加第二圈内描边；Dock 同样使用单层边缘。
11. 玻璃高光通过 `--fmd-pointer-x/y` 跟随指针，只改变装饰层，不改变命中区域；所有弹簧动画都必须有 reduced-motion 降级。

## 7. 折射与性能

分三阶段：

| 阶段 | 实现 | 适用范围 |
| --- | --- | --- |
| G1 | CSS 玻璃（blur + tint + rim） | 全部页面，P6 必做 |
| G2 | 交互态：按压缩放、光泽、弹簧 | 按钮/滑块/开关 |
| G3 | CSS 镜面折射、移动透镜、极光背景 | 导航、搜索、播放 Dock、播放详情；不引入 WebGL |

性能预算：

- 同屏大面积 blur 层 ≤ 3。
- 低于 30 fps 时自动关闭折射（G3），保留 frost。
- 提供设置项“降低透明效果”，等价 `prefers-reduced-transparency`。
- 测试机：macOS Apple Silicon、Windows 中端核显。

## 8. 可访问性

- `prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 时，玻璃变为不透明底色并去掉 blur。
- `prefers-reduced-motion: reduce` 时取消弹簧与缩放，只保留颜色变化。
- 文本对比度：正文 ≥ 4.5:1，大文本 ≥ 3:1；clear 玻璃上避免小字。
- 键盘焦点必须可见：`outline: 2px solid var(--fmd-accent)`，不要 `outline: none`。
- 图标按钮、Slider、Switch、Progress 必须有可读名称。

降级 CSS：

```css
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .fmd-glass:not(.glass-button--primary, .glass-button--destructive, .glass-button--ghost) {
    background-color: var(--fmd-surface-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .fmd-glass { transition: none; }
}
```

## 9. Electron 注意事项

- 主窗口为透明窗口时，`backdrop-filter` 成本更高；默认开启，低性能设备可关闭。
- 桌面歌词窗口背景透明，玻璃层只用于单层歌词卡片，避免整窗 blur；歌词与控制组共享这一层，不再叠加黑色工具条。
- 歌词透明度只作用于文字，不降低控制按钮可读性；锁定歌词时移除玻璃背景、模糊与阴影。
- 桌面歌词控制按钮使用 28px ghost 图标按钮，并提供 `aria-label`、可见焦点和 reduced-motion / reduced-transparency 降级。
- 窗口缩放时避免触发大面积重绘；玻璃容器使用 `contain: paint`。
- 截图/录屏时提供“性能模式”开关，关闭折射与动画。

## 10. 验收清单

- [ ] 所有玻璃都有可见背景
- [ ] 没有嵌套玻璃
- [ ] 尺寸只使用 sm/md/lg
- [ ] 亮色/暗色对比度达标
- [ ] reduced-transparency / reduced-motion 降级生效
- [ ] 键盘焦点可见
- [ ] 同屏 blur 层 ≤ 3
- [ ] 低性能模式可关闭折射
