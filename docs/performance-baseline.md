# 启动与性能基线

记录当前版本的性能现状，供后续版本对比。超过 `engineering.md` 预算的项不代表阻塞，只是后续优化的输入。

## 1. 测量口径

| 指标 | 定义 | 采集方式 |
| --- | --- | --- |
| 冷启动 | 从启动进程到主界面可交互（`#toolbar` 搜索框可见且设置已加载） | 外部计时，全新 `userData` 目录，每次启动前写入初始设置 |
| 空闲内存 | 数据初始化完成后静置 10 秒，Electron 所有进程 working set 之和 | `app.getAppMetrics()` 汇总 `memory.workingSetSize` |
| 搜索 P95 | 从提交搜索到首条结果可见 | 默认音源 `all` + 音乐类型，串行 8 个关键词，每个关键词前清空结果 |
| 切歌耗时 | 点击下一首到新歌开始出声 | 需要自定义音源提供播放链接，本轮未测 |

测量脚本：[scripts/measure-baseline.cjs](../scripts/measure-baseline.cjs)

```bash
pnpm build
pnpm run baseline
# 可选环境变量
# FMD_BASELINE_RUNS=5 FMD_BASELINE_IDLE_MS=10000 FMD_BASELINE_SEARCH_RUNS=8
# FMD_BASELINE_KEYWORDS="Jay Chou,Taylor Swift"
```

## 2. 环境

| 项 | 值 |
| --- | --- |
| 测量时间 | 2026-12-09 |
| 平台 | macOS（darwin 27.2.0） |
| 架构 | arm64 |
| CPU | Apple M5 Pro（18 核） |
| 内存 | 48 GB |
| Node | v22.23.5 |
| Electron | 43.8.13 |
| 应用版本 | 0.1.0 |
| 提交 | `5dceee1` |

## 3. 结果

### 3.1 冷启动（5 次，全新 userData）

| 样本 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| ms | 418 | 434 | 431 | 457 | 450 |

| 指标 | 值 | 预算 | 结论 |
| --- | --- | --- | --- |
| 中位数 | 434 ms | < 1500 ms | 通过 |
| P95 | 457 ms | < 1500 ms | 通过 |

### 3.2 空闲内存（静置 10 秒，5 次）

| 指标 | 值 | 预算 | 结论 |
| --- | --- | --- | --- |
| 中位数 | 718.3 MB | < 250 MB | 超出，需在 P1/P6 优化 |
| P95 | 721.0 MB | < 250 MB | 超出，需在 P1/P6 优化 |

典型进程分布（单次采样，working set）：

| 进程 | 约占用 |
| --- | --- |
| Browser | 203 MB |
| GPU | 150 MB |
| Tab（主窗口渲染进程） | 211–216 MB |
| Utility × 3 | 42–56 MB |
| 合计 | 713–721 MB |

口径说明：working set 包含共享内存页，通常高于进程独占内存；此处保持与 Electron `getAppMetrics()` 一致，便于同一脚本跨平台对比。

### 3.3 搜索 P95（8 次，默认 `all` 音源）

| 关键词 | ms |
| --- | --- |
| Jay Chou | 797 |
| Taylor Swift | 1295 |
| Adele | 788 |
| Coldplay | 786 |
| Eminem | 787 |
| Bruno Mars | 1292 |
| Ariana Grande | 1289 |
| Ed Sheeran | 786 |

| 指标 | 值 | 预算 | 结论 |
| --- | --- | --- | --- |
| 中位数 | 788 ms | < 1500 ms | 通过 |
| P95 | 1295 ms | < 1500 ms | 通过 |
| 失败次数 | 0 | 0 | 通过 |

搜索耗时受网络与各音源服务端影响，后续 Provider 改造（P5）后应按同一脚本复测。

### 3.4 切歌耗时

未测：应用播放需要先导入自定义音源脚本才能获取播放链接。待提供可用的测试音源后补充，测量方式为“点击下一首 → 音频 `playing` 事件”。

### 3.5 10k 虚拟列表（2026-12-10）

| 项 | 值 | 预算 | 结论 |
| --- | --- | --- | --- |
| 列表行数 | 10,000 × 32px | 10k | 通过 |
| 单帧渲染行数 | < 60 | 仅视口窗口 | 通过 |
| 滚动期间最长任务 | < 50 ms（断言） | < 50 ms | 通过 |
| 平均帧间隔 | < 16.9 ms（断言，约 60fps） | ≤ 16.7 ms 目标 | 通过 |

采集方式：`pnpm build && pnpm exec playwright test tests/e2e/glass-virtual.spec.ts`。用例在 `/glass-demo` 挂载 10k 行虚拟列表，滚动 60 步并记录 `PerformanceObserver` longtask 与 `requestAnimationFrame` 帧间隔；阈值为回归保护，非绝对性能上限。

## 4. 平台进度

| 平台 | 状态 | 说明 |
| --- | --- | --- |
| macOS | 已测 | 见上文，2026-12-09 |
| Windows | 待测 | 需在 Windows 环境执行 `pnpm build && pnpm run baseline` |

## 5. 后续动作

1. 每次发布前复测启动与内存。
2. 补充切歌耗时（缓存命中与未命中两组）。
3. 复测搜索 P95，并记录单源故障时的降级表现。
4. 提供测试音源后补齐 Windows 与切歌数据。
