# ADR-0007: 平台支持范围

- 状态: Accepted（Linux 范围由 ADR-0010 收紧）
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

Electron 43 不支持 Windows 7；发布与验证渠道集中在 Windows 10+ 与 macOS。为避免无法兑现的支持承诺，需要明确平台边界。

## 决策

- 支持 Windows 10 及以上（x64 / arm64）。
- 支持 macOS（Intel / Apple Silicon）。
- 数据目录 `Data/`，主库 `free-musicdock.db`。

## 后果

- 代码与构建只覆盖受支持平台。
- 不受支持的系统不提供构建产物与问题支持。
- 平台相关分支与打包配置保持最小集合。

## 备选

- 支持 Windows 7：需要旧 Electron，安全与维护成本高。
- 扩展到更多平台：缺少签名与持续验证，见 ADR-0010。
