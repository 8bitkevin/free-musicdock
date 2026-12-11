# ADR-0012: AudioGraph 通过注入音频后端访问 Web Audio

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

`src/domain/playback/audio-graph.ts` 需要封装 Audio 元素与 Web Audio 节点，提供音量、EQ、混响、变速与输出设备切换。但 ADR-0003 规定 Domain 不依赖 Vue/Electron/DOM，且 `src/domain/**` 已有 ESLint import 边界。

## 决策

- 在 Domain 内定义窄接口（`AudioContextLike`、`AudioElementLike`、`GainNodeLike` 等）描述所需能力。
- `AudioGraph` 只负责节点拓扑与播放控制逻辑，通过构造函数注入 `context` 与 `createElement`。
- 渲染进程接线时传入真实 `AudioContext`/`HTMLAudioElement`；单元测试使用 fake 实现，保持 `environment: 'node'`。
- 变速使用 `playbackRate + preservesPitch`；AudioWorklet 变调不在本任务范围内。

## 后果

- Domain 保持可单测，不引入 DOM 全局。
- 真实对象需要一次渲染层适配；若结构类型不完全匹配，适配器负责收窄/转换。
- AudioGraph 不拥有 `AudioContext` 生命周期，关闭由调用方负责。

## 备选

- 在 Domain 直接使用 DOM/Web Audio 类型：实现最快，但违反 ADR-0003，测试需 jsdom 与全局 mock。
- 把 AudioGraph 放在渲染层：无法在 Node 单测中验证节点链与设备回退。
