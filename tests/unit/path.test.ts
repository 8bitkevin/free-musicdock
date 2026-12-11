import { describe, expect, it } from 'vitest'
import { basename, extname, joinPath } from '@shared/path'

describe('shared path helpers', () => {
  it('joinPath 兼容 POSIX 与 Windows', () => {
    expect(joinPath('/a/b', 'c/d')).toBe('/a/b/c/d')
    expect(joinPath('/a/b/', 'c')).toBe('/a/b/c')
    expect(joinPath('/', 'tmp')).toBe('/tmp')
    expect(joinPath('C:\\a\\b', 'c/d')).toBe('C:\\a\\b\\c\\d')
    expect(joinPath('C:\\a\\b\\', 'c')).toBe('C:\\a\\b\\c')
    expect(joinPath('C:\\', 'a')).toBe('C:\\a')
    expect(joinPath('', 'a')).toBe('a')
    expect(joinPath()).toBe('')
  })

  it('basename 兼容两种分隔符', () => {
    expect(basename('/a/b/c.mp3')).toBe('c.mp3')
    expect(basename('C:\\a\\b\\c.mp3')).toBe('c.mp3')
    expect(basename('/a/b/c.mp3', '.mp3')).toBe('c')
    expect(basename('/a/b/')).toBe('b')
  })

  it('extname 与 node:path 常见行为一致', () => {
    expect(extname('/a/b/c.mp3')).toBe('.mp3')
    expect(extname('C:\\a\\b\\c.flac')).toBe('.flac')
    expect(extname('/a/b/.bashrc')).toBe('')
    expect(extname('/a/b/c')).toBe('')
  })
})
