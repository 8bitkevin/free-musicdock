// 渲染层 Buffer polyfill：sandbox 渲染进程没有 Node 全局，统一注入 buffer 包。
// 必须在其他业务模块之前导入。

import { Buffer as NodeBuffer } from '@buffer-polyfill'

const globalScope = globalThis as unknown as { Buffer?: typeof NodeBuffer }
globalScope.Buffer ??= NodeBuffer
