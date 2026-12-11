// 文件能力白名单：渲染层只能读取用户数据、下载、音乐目录，
// 或本次会话中用户通过系统对话框明确选择过的路径。
// 该模块不依赖 Electron，便于独立单测。

import fs from 'node:fs'
import path from 'node:path'

const authorized = new Set<string>()

// 统一解析符号链接，避免通过链接逃逸白名单。
// 目标可能尚不存在（如待读取前的路径），此时解析最近的已存在祖先。
const canonical = (target: string): string => {
  const resolved = path.resolve(target)
  const suffix: string[] = []
  let current = resolved
  for (;;) {
    try {
      const real = fs.realpathSync(current)
      return suffix.length ? path.join(real, ...suffix.reverse()) : real
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return resolved
      suffix.push(path.basename(current))
      current = parent
    }
  }
}

export const authorizePath = (target?: string): void => {
  if (!target) return
  authorized.add(canonical(target))
}

export const authorizePaths = (targets?: readonly string[]): void => {
  for (const target of targets ?? []) authorizePath(target)
}

const isInside = (target: string, root: string): boolean => {
  const relative = path.relative(root, target)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export const isPathAllowed = (target: string, roots: readonly string[]): boolean => {
  const allowed = [...roots.map(canonical), ...authorized]
  const resolved = canonical(target)
  return allowed.some(root => isInside(resolved, root))
}
