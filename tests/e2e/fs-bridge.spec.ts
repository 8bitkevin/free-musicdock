import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
    const root = mkdtempSync(path.join(tmpdir(), 'fmd-fs-e2e-'))
    const source = path.join(root, 'a.txt')
    const copied = path.join(root, 'b.txt')
    const moved = path.join(root, 'c.txt')
    writeFileSync(source, 'hello fs')

    try {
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
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
