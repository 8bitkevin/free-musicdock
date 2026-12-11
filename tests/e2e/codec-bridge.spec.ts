import { deflateSync } from 'node:zlib'
import { expect, test } from './helpers'

interface CodecBridge {
  crypto: {
    hashSync: (algorithm: string, data: string) => string
  }
  zlib: {
    inflate: (options: { data: Uint8Array }) => Promise<Uint8Array>
  }
  library: {
    getMusicFilePic: unknown
    readFmdConfigFile: unknown
  }
  download: {
    createDownloadTasks: unknown
    onAction: unknown
  }
  env: {
    platform: string
    arch: string
    appVersion: string
    isProd: boolean
  }
}

test.describe('preload codec bridge', () => {
  test('渲染层通过 Main 完成摘要与解压', async({ launched }) => {
    const compressed = deflateSync(Buffer.from('bridge codec')).toString('base64')

    const result = await launched.page.evaluate(async(base64) => {
      const binary = atob(base64)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)

      const api = (window as unknown as { fmd: CodecBridge }).fmd
      const hash = api.crypto.hashSync('md5', 'abc')
      const inflated = await api.zlib.inflate({ data: bytes })
      return { hash, text: new TextDecoder().decode(inflated) }
    }, compressed)

    expect(result).toEqual({
      hash: '900150983cd24fb0d6963f7d28e17f72',
      text: 'bridge codec',
    })
  })

  test('library 与 download 桥已暴露', async({ launched }) => {
    const surface = await launched.page.evaluate(() => {
      const api = (window as unknown as { fmd: CodecBridge }).fmd
      return {
        library: typeof api.library?.getMusicFilePic,
        config: typeof api.library?.readFmdConfigFile,
        download: typeof api.download?.createDownloadTasks,
        action: typeof api.download?.onAction,
        platform: api.env?.platform,
        version: typeof api.env?.appVersion,
      }
    })

    expect(surface).toEqual({
      library: 'function',
      config: 'function',
      download: 'function',
      action: 'function',
      platform: process.platform,
      version: 'string',
    })
  })

  test('worker 在关闭 worker Node 集成后仍可用（Buffer polyfill）', async({ launched }) => {
    const result = await launched.page.evaluate(async() => {
      const worker = (window as unknown as {
        fmdRuntime: { worker: { main: { langS2t: (value: string) => Promise<string> } } }
      }).fmdRuntime.worker.main
      const bytes = new TextEncoder().encode('音乐')
      const input = btoa(String.fromCharCode(...bytes))
      const output = await worker.langS2t(input)
      return new TextDecoder().decode(Uint8Array.from(atob(output), char => char.charCodeAt(0)))
    })

    expect(result).toBe('音樂')
  })
})
