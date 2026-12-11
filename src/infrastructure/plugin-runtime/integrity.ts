/**
 * 插件完整性校验：安装前与加载前都要求 sha256 匹配。
 */

import { createHash } from 'node:crypto'

export const sha256Hex = (content: string | Uint8Array): string =>
  createHash('sha256').update(content).digest('hex')

export const verifyPluginIntegrity = (content: string | Uint8Array, expectedSha256: string): boolean => {
  if (!expectedSha256) return false
  return sha256Hex(content) === expectedSha256.toLowerCase()
}
