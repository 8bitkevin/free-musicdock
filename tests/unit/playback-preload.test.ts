import { describe, expect, it } from 'vitest'
import {
  CrossfadeController,
  Preloader,
  type FadeChannel,
  type PreloadAudioPort,
} from '../../src/domain/playback/preload'
import type { StreamRequest, Timer, TimerHandle } from '../../src/domain/playback/resolver'
import type { Quality, StreamResult, TrackRef } from '../../src/domain/sources/provider'
import type { StreamResolverPort } from '../../src/domain/playback/engine'

const track = (id: string, source = 'p1'): TrackRef => ({ id, source })

const streamResult = (id: string, expiresAt = 0): StreamResult => ({
  url: `https://cdn.example/${id}.mp3`,
  providerId: 'p1',
  quality: '128k',
  expiresAt,
})

const flush = async(): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

class FakePreloadElement implements PreloadAudioPort {
  loadedUrl = ''
  destroyCount = 0
  private readonly listeners = new Map<'canplay' | 'error', Set<() => void>>()

  load(url: string): void {
    this.loadedUrl = url
  }

  destroy(): void {
    this.destroyCount += 1
  }

  on(type: 'canplay' | 'error', listener: () => void): () => void {
    let bucket = this.listeners.get(type)
    if (!bucket) {
      bucket = new Set()
      this.listeners.set(type, bucket)
    }
    bucket.add(listener)
    return () => {
      bucket?.delete(listener)
    }
  }

  emit(type: 'canplay' | 'error'): void {
    const bucket = this.listeners.get(type)
    if (!bucket) return
    for (const listener of [...bucket]) listener()
  }
}

class FakeResolver implements StreamResolverPort {
  readonly requests: StreamRequest[] = []
  behavior: (request: StreamRequest) => Promise<StreamResult> = async request => streamResult(request.track.id)

  resolve(request: StreamRequest): Promise<StreamResult> {
    this.requests.push(request)
    return this.behavior(request)
  }
}

class ManualTimer implements Timer {
  private tasks: Array<{ callback: () => void; cancelled: boolean; delayMs: number }> = []

  setTimeout(callback: () => void, delayMs: number): TimerHandle {
    const task = { callback, cancelled: false, delayMs }
    this.tasks.push(task)
    return {
      cancel: () => {
        task.cancelled = true
      },
    }
  }

  runPending(): void {
    const tasks = this.tasks
    this.tasks = []
    for (const task of tasks) {
      if (!task.cancelled) task.callback()
    }
  }

  get pending(): number {
    return this.tasks.filter(task => !task.cancelled).length
  }
}

const createPreloader = (options: { now?: () => number; quality?: Quality; cacheLimit?: number } = {}) => {
  const resolver = new FakeResolver()
  const elements: FakePreloadElement[] = []
  const timer = new ManualTimer()
  const preloader = new Preloader({
    resolver,
    createElement: () => {
      const element = new FakePreloadElement()
      elements.push(element)
      return element
    },
    quality: options.quality ?? '128k',
    timer,
    now: options.now ?? (() => 0),
    cacheLimit: options.cacheLimit,
  })
  return { preloader, resolver, elements, timer }
}

const completePreload = async(
  harness: ReturnType<typeof createPreloader>,
  next: TrackRef,
): Promise<void> => {
  expect(harness.preloader.preload(next)).toBe(true)
  await flush()
  harness.elements.at(-1)?.emit('canplay')
  await flush()
}

describe('Preloader 预解析阈值', () => {
  it('剩余时长超过 15 s 不预加载，进入窗口后只发起一次', async() => {
    const harness = createPreloader()
    const next = track('b')

    expect(harness.preloader.maybePreload(next, 160_000, 180_000)).toBe(false)
    expect(harness.resolver.requests).toHaveLength(0)

    expect(harness.preloader.maybePreload(next, 166_000, 180_000)).toBe(true)
    expect(harness.preloader.pendingKey).toBe('b:p1:128k')
    expect(harness.preloader.maybePreload(next, 167_000, 180_000)).toBe(false)
    expect(harness.resolver.requests).toHaveLength(1)
  })

  it('无下一曲、时长未知或已结束时跳过', () => {
    const harness = createPreloader()
    expect(harness.preloader.maybePreload(null, 0, 180_000)).toBe(false)
    expect(harness.preloader.maybePreload(track('b'), 0, 0)).toBe(false)
    expect(harness.preloader.maybePreload(track('b'), 180_000, 180_000)).toBe(false)
    expect(harness.resolver.requests).toHaveLength(0)
  })
})

describe('Preloader 校验与缓存', () => {
  it('canplay 校验通过后写入缓存，take 后不再命中', async() => {
    const harness = createPreloader()
    const next = track('b')

    await completePreload(harness, next)

    expect(harness.elements[0]?.loadedUrl).toBe('https://cdn.example/b.mp3')
    expect(harness.elements[0]?.destroyCount).toBe(1)
    expect(harness.preloader.pendingKey).toBeNull()
    expect(harness.preloader.peek(next)).toMatchObject({ url: 'https://cdn.example/b.mp3' })
    expect(harness.preloader.take(next)).toMatchObject({ url: 'https://cdn.example/b.mp3' })
    expect(harness.preloader.take(next)).toBeNull()
    expect(harness.preloader.size).toBe(0)
  })

  it('校验失败或超时不写缓存，且可再次预加载', async() => {
    const failed = createPreloader()
    failed.preloader.preload(track('b'))
    await flush()
    failed.elements[0]?.emit('error')
    await flush()
    expect(failed.preloader.peek(track('b'))).toBeNull()
    expect(failed.preloader.pendingKey).toBeNull()
    expect(failed.preloader.preload(track('b'))).toBe(true)

    const timeout = createPreloader()
    timeout.preloader.preload(track('c'))
    await flush()
    expect(timeout.timer.pending).toBe(1)
    timeout.timer.runPending()
    await flush()
    expect(timeout.preloader.peek(track('c'))).toBeNull()
  })

  it('解析失败不抛出，也不阻塞后续', async() => {
    const harness = createPreloader()
    harness.resolver.behavior = async() => {
      throw new Error('offline')
    }

    expect(harness.preloader.preload(track('b'))).toBe(true)
    await flush()
    expect(harness.preloader.peek(track('b'))).toBeNull()
    expect(harness.preloader.pendingKey).toBeNull()
  })

  it('缓存过期后不再返回', async() => {
    const harness = createPreloader({ now: () => 1000 })
    harness.resolver.behavior = async request => streamResult(request.track.id, 500)

    await completePreload(harness, track('b'))
    expect(harness.preloader.peek(track('b'))).toBeNull()
  })

  it('切换预加载目标会取消旧请求', async() => {
    const harness = createPreloader()
    const first = deferred<StreamResult>()
    harness.resolver.behavior = () => first.promise

    expect(harness.preloader.preload(track('b'))).toBe(true)
    await flush()
    expect(harness.resolver.requests).toHaveLength(1)

    expect(harness.preloader.preload(track('c'))).toBe(true)
    expect(harness.resolver.requests[0]?.signal.aborted).toBe(true)
    expect(harness.preloader.pendingKey).toBe('c:p1:128k')

    first.resolve(streamResult('b'))
    await flush()
    expect(harness.preloader.peek(track('b'))).toBeNull()
  })

  it('切换音质会清空缓存', async() => {
    const harness = createPreloader()
    await completePreload(harness, track('b'))
    expect(harness.preloader.peek(track('b'))).not.toBeNull()

    harness.preloader.setQuality('320k')
    expect(harness.preloader.quality).toBe('320k')
    expect(harness.preloader.peek(track('b'))).toBeNull()
    expect(harness.preloader.maybePreload(track('b'), 170_000, 180_000)).toBe(true)
    expect(harness.resolver.requests).toHaveLength(2)
  })

  it('缓存数量遵守上限', async() => {
    const harness = createPreloader({ cacheLimit: 2 })
    await completePreload(harness, track('a'))
    await completePreload(harness, track('b'))
    await completePreload(harness, track('c'))

    expect(harness.preloader.size).toBe(2)
  })
})

class FakeChannel implements FadeChannel {
  loadedUrl = ''
  playCount = 0
  pauseCount = 0
  readonly volumes: number[] = []
  failPlay = false

  load(url: string): void {
    this.loadedUrl = url
  }

  async play(): Promise<void> {
    this.playCount += 1
    if (this.failPlay) throw new Error('play failed')
  }

  pause(): void {
    this.pauseCount += 1
  }

  setVolume(volume: number): void {
    this.volumes.push(volume)
  }
}

const createCrossfade = (options: { fadeMs?: number; steps?: number } = {}) => {
  const active = new FakeChannel()
  const inactive = new FakeChannel()
  const timer = new ManualTimer()
  const controller = new CrossfadeController({
    active,
    inactive,
    timer,
    fadeMs: options.fadeMs ?? 40,
    steps: options.steps ?? 4,
  })
  return { controller, active, inactive, timer }
}

const runFadeSteps = async(timer: ManualTimer, steps: number): Promise<void> => {
  for (let index = 0; index < steps; index += 1) {
    await flush()
    timer.runPending()
  }
}

describe('CrossfadeController 无缝切歌', () => {
  it('双通道淡入淡出后切换 active', async() => {
    const { controller, active, inactive, timer } = createCrossfade({ fadeMs: 40, steps: 4 })

    const switching = controller.switchTo('https://cdn.example/b.mp3')
    await flush()
    expect(controller.fading).toBe(true)
    await runFadeSteps(timer, 4)
    const result = await switching

    expect(result).toMatchObject({ ok: true, faded: true, channel: inactive })
    expect(controller.active).toBe(inactive)
    expect(controller.fading).toBe(false)
    expect(inactive.loadedUrl).toBe('https://cdn.example/b.mp3')
    expect(inactive.volumes.at(-1)).toBe(1)
    expect(active.volumes.at(-1)).toBe(0)
    expect(active.pauseCount).toBe(1)
    expect(inactive.playCount).toBe(1)
  })

  it('新通道播放失败时保留旧通道，返回 ok=false', async() => {
    const { controller, active, inactive } = createCrossfade()
    inactive.failPlay = true

    const result = await controller.switchTo('https://cdn.example/b.mp3')

    expect(result).toMatchObject({ ok: false, faded: false, channel: active })
    expect(controller.active).toBe(active)
    expect(active.pauseCount).toBe(0)
    expect(inactive.pauseCount).toBe(1)
    expect(inactive.volumes.at(-1)).toBe(0)
    expect(active.volumes.at(-1)).toBe(1)
  })

  it('fadeMs 为 0 时立即切换且无静音空档', async() => {
    const { controller, active, inactive } = createCrossfade({ fadeMs: 0 })
    const result = await controller.switchTo('https://cdn.example/b.mp3')

    expect(result).toMatchObject({ ok: true, faded: false, channel: inactive })
    expect(controller.active).toBe(inactive)
    expect(active.pauseCount).toBe(1)
    expect(active.volumes.at(-1)).toBe(0)
    expect(inactive.volumes.at(-1)).toBe(1)
  })

  it('dispose 后淡入淡出中止并暂停双通道', async() => {
    const { controller, active, inactive, timer } = createCrossfade({ fadeMs: 40, steps: 4 })
    const switching = controller.switchTo('https://cdn.example/b.mp3')
    await flush()

    controller.dispose()
    await runFadeSteps(timer, 1)
    const result = await switching

    expect(result.ok).toBe(false)
    expect(active.pauseCount).toBe(1)
    expect(inactive.pauseCount).toBe(1)
  })
})
