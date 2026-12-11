import { describe, expect, it } from 'vitest'
import { normalizeDownloadRequest } from '@shared/download'
import { normalizeLibraryRequest } from '@shared/library'

describe('normalizeLibraryRequest', () => {
  it('接受本地扫描与配置读写', () => {
    expect(normalizeLibraryRequest({ op: 'create-local-music', filePaths: ['/a.mp3'] }))
      .toEqual({ op: 'create-local-music', filePaths: ['/a.mp3'] })
    expect(normalizeLibraryRequest({ op: 'read-config', path: '/a.fmdmc' }))
      .toEqual({ op: 'read-config', path: '/a.fmdmc' })
  })

  it('拒绝非法路径与参数', () => {
    expect(() => normalizeLibraryRequest(null)).toThrow('Invalid library payload')
    expect(() => normalizeLibraryRequest({ op: 'create-local-music', filePaths: [1] })).toThrow('Invalid file path')
    expect(() => normalizeLibraryRequest({ op: 'music-file-pic', filePath: '' })).toThrow('Invalid music file path')
    expect(() => normalizeLibraryRequest({ op: 'export-text', savePath: '/a', lists: 'x' })).toThrow('Invalid lists')
    expect(() => normalizeLibraryRequest({ op: 'zip' })).toThrow('Unsupported library op')
  })
})

describe('normalizeDownloadRequest', () => {
  it('接受任务控制操作', () => {
    expect(normalizeDownloadRequest({ op: 'pause', id: 'a' })).toEqual({ op: 'pause', id: 'a' })
    expect(normalizeDownloadRequest({ op: 'remove', id: 'a' })).toEqual({ op: 'remove', id: 'a' })
    expect(normalizeDownloadRequest({ op: 'update-url', id: 'a', url: 'http://x' }))
      .toEqual({ op: 'update-url', id: 'a', url: 'http://x' })
  })

  it('校验开始任务参数与代理', () => {
    const request = normalizeDownloadRequest({
      op: 'start',
      downloadInfo: { id: 'a' },
      savePath: '/music',
      skipExistFile: true,
      proxy: { host: '127.0.0.1', port: 1080 },
    })
    expect(request.op).toBe('start')
    if (request.op !== 'start') throw new Error('unreachable')
    expect(request.skipExistFile).toBe(true)
    expect(request.proxy).toEqual({ host: '127.0.0.1', port: 1080 })

    expect(() => normalizeDownloadRequest({ op: 'start', downloadInfo: 'x', savePath: '/a' }))
      .toThrow('Invalid downloadInfo')
    expect(() => normalizeDownloadRequest({ op: 'start', downloadInfo: {}, savePath: '' }))
      .toThrow('Invalid savePath')
    expect(() => normalizeDownloadRequest({ op: 'start', downloadInfo: {}, savePath: '/a', proxy: { host: '', port: 1 } }))
      .toThrow('Invalid download proxy host')
  })

  it('拒绝非法 id 与未知操作', () => {
    expect(() => normalizeDownloadRequest({ op: 'pause' })).toThrow('Invalid download id')
    expect(() => normalizeDownloadRequest({ op: 'unknown' })).toThrow('Unsupported download op')
    expect(() => normalizeDownloadRequest(null)).toThrow('Invalid download payload')
  })
})
