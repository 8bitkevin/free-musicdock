// UMD vendor 适配：开发模式下 Vite 按 ESM 提供源文件，不能直接默认导入。
// 通过命名空间导入让 UMD 自执行并挂到 globalThis，再兼容构建时的 CommonJS default。

import * as vendor from './infSign.min.js'

export type InfSign = (
  get: Record<string, unknown>,
  post: unknown,
  options: Record<string, unknown>,
) => void

const globalCandidate = (globalThis as typeof globalThis & { infSign?: InfSign }).infSign
const namespaceCandidate = (vendor as { default?: InfSign }).default
const infSign = namespaceCandidate ?? globalCandidate

if (typeof infSign !== 'function') {
  throw new Error('infSign vendor failed to load')
}

export default infSign
