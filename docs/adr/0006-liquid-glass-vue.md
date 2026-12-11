# ADR-0006: Liquid Glass 采用 Vue 自建组件

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

设计方向参考 [Glisse](https://github.com/0kzh/glisse)（MIT）的 Liquid Glass。Glisse 是 React 18+ 组件库，本项目是 Vue 3 + Electron，无法直接依赖其组件。

## 决策

- 不安装 `glisse` 作为运行时依赖。
- 借鉴其材质模型（backdrop + tint + frost + rim + content）、token 语义与可访问性规则。
- 在 `src/renderer/components/glass/` 自建 Vue 组件库。
- 分阶段实现：G1 CSS 玻璃 → G2 交互态 → G3 可选的 canvas/SVG 折射。

## 后果

- 完全控制 Electron 透明窗口、性能降级与主题。
- 需要自己维护组件与视觉回归。
- 可从 Glisse 的规则文档持续校准细节。

## 备选

- 直接用 Glisse：技术栈不兼容。
- 只做普通毛玻璃：视觉目标不达标。
