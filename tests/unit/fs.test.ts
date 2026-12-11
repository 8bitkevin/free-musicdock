import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { normalizeFsRequest } from '@shared/fs'
import { runFsRequest } from '@main/modules/fs/operations'
import { authorizePath, isPathAllowed } from '@main/modules/fs/policy'

const root = mkdtempSync(path.join(tmpdir(), 'fmd-fs-test-'))

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('normalizeFsRequest', () => {
  it('接受单路径与双路径操作', () => {
    expect(normalizeFsRequest({ op: 'exists', path: '/a' })).toEqual({ op: 'exists', path: '/a' })
    expect(normalizeFsRequest({ op: 'read-text', path: '/a' })).toEqual({ op: 'read-text', path: '/a' })
    expect(normalizeFsRequest({ op: 'copy', source: '/a', target: '/b' }))
      .toEqual({ op: 'copy', source: '/a', target: '/b' })
    expect(normalizeFsRequest({ op: 'move', source: '/a', target: '/b' }))
      .toEqual({ op: 'move', source: '/a', target: '/b' })
  })

  it('拒绝非法路径与未知操作', () => {
    expect(() => normalizeFsRequest(null)).toThrow('Invalid fs payload')
    expect(() => normalizeFsRequest({ op: 'exists', path: '' })).toThrow('Invalid fs path')
    expect(() => normalizeFsRequest({ op: 'exists', path: 1 })).toThrow('Invalid fs path')
    expect(() => normalizeFsRequest({ op: 'exists', path: 'a\0b' })).toThrow('Invalid fs path')
    expect(() => normalizeFsRequest({ op: 'copy', source: '/a' })).toThrow('Invalid fs target')
    expect(() => normalizeFsRequest({ op: 'zip' })).toThrow('Unsupported fs op')
  })
})

describe('runFsRequest', () => {
  it('exists / read-text / mkdir', async() => {
    const missing = await runFsRequest({ op: 'exists', path: path.join(root, 'missing.txt') })
    expect(missing).toEqual({ ok: true, value: false })

    const dir = path.join(root, 'nested', 'dir')
    expect(await runFsRequest({ op: 'mkdir', path: dir })).toEqual({ ok: true, value: null })
    expect(existsSync(dir)).toBe(true)

    const file = path.join(dir, 'a.txt')
    writeFileSync(file, 'hello fs')
    expect(await runFsRequest({ op: 'exists', path: file })).toEqual({ ok: true, value: true })
    expect(await runFsRequest({ op: 'read-text', path: file })).toEqual({ ok: true, value: 'hello fs' })
  })

  it('copy / move / remove', async() => {
    const source = path.join(root, 'copy-source.txt')
    const target = path.join(root, 'copy-target.txt')
    const moved = path.join(root, 'moved.txt')
    writeFileSync(source, 'data')

    expect(await runFsRequest({ op: 'copy', source, target })).toEqual({ ok: true, value: null })
    expect(readFileSync(target, 'utf8')).toBe('data')

    expect(await runFsRequest({ op: 'move', source: target, target: moved })).toEqual({ ok: true, value: null })
    expect(existsSync(target)).toBe(false)
    expect(readFileSync(moved, 'utf8')).toBe('data')

    expect(await runFsRequest({ op: 'remove', path: moved })).toEqual({ ok: true, value: null })
    expect(existsSync(moved)).toBe(false)

    // 文件不存在时 remove 视为成功
    expect(await runFsRequest({ op: 'remove', path: moved })).toEqual({ ok: true, value: null })
  })

  it('读取不存在的文件返回错误对象', async() => {
    const result = await runFsRequest({ op: 'read-text', path: path.join(root, 'nope.txt') })
    expect(result.ok).toBe(false)
  })
})

describe('fs path policy', () => {
  it('只允许白名单目录内的路径', () => {
    const inside = path.join(root, 'inner', 'track.mp3')
    expect(isPathAllowed(inside, [root])).toBe(true)
    expect(isPathAllowed(path.join(root, '..', 'outside.mp3'), [root])).toBe(false)
  })

  it('用户通过对话框选择的文件会被授权', () => {
    const picked = path.join(root, 'picked.js')
    writeFileSync(picked, '// script')
    expect(isPathAllowed(picked, [])).toBe(false)
    authorizePath(picked)
    expect(isPathAllowed(picked, [])).toBe(true)
  })

  it('拒绝通过 .. 逃逸到白名单外', () => {
    const escaped = path.join(root, '..', 'secret.txt')
    expect(isPathAllowed(escaped, [root])).toBe(false)
  })
})
