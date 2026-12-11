# ADR-0005: Zod 类型化 IPC

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

当前 IPC 只有字符串 channel，类型只在编译期存在，运行时无参数校验、无发送方校验、无权限模型。

## 决策

- 每个 channel 绑定 Zod schema。
- Main 侧 `safeParse` 失败即拒绝并记录。
- 校验发送方窗口白名单。
- 统一 `IpcResult` 错误结构。
- preload 只暴露按域方法，不暴露通用 channel。

## 后果

- 运行时安全提升，协议可生成文档。
- 需要维护 schema 与类型同步。
- 旧 channel 需要一个版本的适配器。

## 备选

- 仅依赖 TypeScript：无法防止运行时非法输入。
- TypeBox：可行，但团队更熟悉 Zod。
