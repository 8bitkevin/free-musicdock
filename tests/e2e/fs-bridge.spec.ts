import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from './helpers'

interface FsBridge {
  fs: {
    exists: (path: string) => Promise<boolean>
    readTextFile: (path: string) => Promise<string>
    copyFile: (source: string, target: string) => Promise<void>
    moveFile: (source: string, target: string) => Promise<void>
    remove: (path: string) => Promise<void>
  }
}

test.describe('preload fs bridge', () => {
  test('渲染层通过 Main 完成文件读写与移动删除', async({ launched }) => {
    // 使用应用数据目录内的路径，符合 Main 侧路径白名单
    const root = path.join(launched.userDataDir, 'Data', 'fs-e2e')
    mkdirSync(root, { recursive: true })
    const source = path.join(root, 'a.txt')
    const copied = path.join(root, 'b.txt')
    const moved = path.join(root, 'c.txt')
    writeFileSync(source, 'hello fs')

    const result = await launched.page.evaluate(async(paths) => {
      const api = (window as unknown as { fmd: FsBridge }).fmd
      const exists = await api.fs.exists(paths.source)
      const text = await api.fs.readTextFile(paths.source)
      await api.fs.copyFile(paths.source, paths.copied)
      await api.fs.moveFile(paths.copied, paths.moved)
      const movedExists = await api.fs.exists(paths.moved)
      await api.fs.remove(paths.moved)
      const removed = await api.fs.exists(paths.moved)
      return { exists, text, movedExists, removed }
    }, { source, copied, moved })

    expect(result).toEqual({ exists: true, text: 'hello fs', movedExists: true, removed: false })
    expect(existsSync(source)).toBe(true)
    expect(existsSync(moved)).toBe(false)
  })

  test('白名单之外的路径被拒绝', async({ launched }) => {
    const outside = mkdtempSync(path.join(tmpdir(), 'fmd-fs-denied-'))
    const target = path.join(outside, 'secret.txt')
    writeFileSync(target, 'secret')

    try {
      const rejected = await launched.page.evaluate(async(filePath) => {
        const api = (window as unknown as { fmd: FsBridge }).fmd
        try {
          await api.fs.readTextFile(filePath)
          return false
        } catch {
          return true
        }
      }, target)
      expect(rejected).toBe(true)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })
})
