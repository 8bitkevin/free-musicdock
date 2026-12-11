import type { Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'

process.env.FMD_API_TOKEN = 'test-token-that-is-long-enough'
process.env.FMD_API_INSTANCE = 'test-instance'
const { startServer } = await import('../../tools/local-music-api/server.mjs')

const running = new Set<Server>()
const track = (server: Server): Server => {
  running.add(server)
  return server
}

const authorized = { authorization: `Bearer ${process.env.FMD_API_TOKEN}` }

afterEach(async() => {
  vi.restoreAllMocks()
  for (const server of running) {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
  running.clear()
})

describe('local music API security', () => {
  it('要求 Bearer token、拒绝浏览器 Origin，并完成实例握手', async() => {
    const { server, port, instance } = await startServer({ port: 0, providerOrder: [] })
    track(server)
    const base = `http://127.0.0.1:${port}`

    const anonymous = await fetch(`${base}/health`)
    expect(anonymous.status).toBe(401)
    expect(anonymous.headers.get('access-control-allow-origin')).toBeNull()

    const browser = await fetch(`${base}/health`, {
      headers: { ...authorized, origin: 'https://attacker.example' },
    })
    expect(browser.status).toBe(403)

    const response = await fetch(`${base}/health`, { headers: authorized })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({ ok: true, instance, port })
  })

  it('对本地请求限流', async() => {
    const { server, port } = await startServer({ port: 0, providerOrder: [], rateLimit: 2 })
    track(server)
    const url = `http://127.0.0.1:${port}/health`
    expect((await fetch(url, { headers: authorized })).status).toBe(200)
    expect((await fetch(url, { headers: authorized })).status).toBe(200)
    expect((await fetch(url, { headers: authorized })).status).toBe(429)
  })

  it('客户端断连会中止正在进行的取流操作', async() => {
    let markStarted: () => void = () => {}
    const started = new Promise<void>(resolve => { markStarted = resolve })
    let markAborted: () => void = () => {}
    const aborted = new Promise<void>(resolve => { markAborted = resolve })
    let requestSignal: AbortSignal | undefined
    const resolveSong = (...args: unknown[]): Promise<null> => {
      requestSignal = args[5] as AbortSignal
      markStarted()
      return new Promise(() => {
        requestSignal?.addEventListener('abort', () => markAborted(), { once: true })
      })
    }
    const { server, port } = await startServer({ port: 0, providerOrder: ['kuwo'], resolveSong })
    track(server)

    const controller = new AbortController()
    const request = fetch(`http://127.0.0.1:${port}/url?name=cancellation-test`, {
      headers: authorized,
      signal: controller.signal,
    })
    await started
    controller.abort()
    await expect(request).rejects.toThrow()
    await aborted
    expect(requestSignal?.aborted).toBe(true)
  })

  it('失败与成功日志均不包含歌曲或查询信息', async() => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const info = vi.spyOn(console, 'log').mockImplementation(() => {})
    const secretTitle = '不应写入日志的歌名'
    const { server, port } = await startServer({ port: 0, providerOrder: [] })
    track(server)

    const response = await fetch(`http://127.0.0.1:${port}/url?name=${encodeURIComponent(secretTitle)}`, {
      headers: authorized,
    })
    expect(response.status).toBe(404)
    const logs = [...error.mock.calls, ...info.mock.calls].flat().join(' ')
    expect(logs).not.toContain(secretTitle)
    expect(logs).not.toContain(encodeURIComponent(secretTitle))
  })

  it('相同歌曲的失败结果会短暂缓存，避免重复请求平台', async() => {
    let calls = 0
    const resolveSong = async(): Promise<null> => {
      calls += 1
      return null
    }
    const { server, port } = await startServer({ port: 0, providerOrder: ['netease'], resolveSong })
    track(server)
    const url = `http://127.0.0.1:${port}/url?name=negative-cache-song&quality=128k&source=kg`

    expect((await fetch(url, { headers: authorized })).status).toBe(404)
    expect((await fetch(url, { headers: authorized })).status).toBe(404)
    expect(calls).toBe(1)
  })

  it('平台限流后进入冷却并跳过该平台', async() => {
    const calls: string[] = []
    const resolveSong = async(provider: string) => {
      calls.push(provider)
      if (provider === 'netease') {
        throw Object.assign(new Error('您操作太频繁了，请稍后再试'), { code: 'RATE_LIMITED' })
      }
      return {
        audioUrl: 'http://example.com/a.mp3',
        quality: '128k',
        score: 100,
        song: { id: '1', name: 'song', artist: 'artist', album: '' },
      }
    }
    const { server, port } = await startServer({ port: 0, providerOrder: ['netease', 'kugou'], resolveSong })
    track(server)
    const url = `http://127.0.0.1:${port}/url?name=cooldown-song&quality=128k`

    expect((await fetch(url, { headers: authorized })).status).toBe(200)
    expect((await fetch(url, { headers: authorized })).status).toBe(200)
    expect(calls.filter(provider => provider === 'netease')).toHaveLength(1)
  })

  it('全部平台冷却时返回限流提示', async() => {
    const resolveSong = async() => {
      throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMITED' })
    }
    const { server, port } = await startServer({ port: 0, providerOrder: ['kuwo'], resolveSong })
    track(server)
    const url = `http://127.0.0.1:${port}/url?name=all-cooling-song&quality=128k&source=kg`

    expect((await fetch(url, { headers: authorized })).status).toBe(503)
    expect((await fetch(url, { headers: authorized })).status).toBe(503)
  })
})
