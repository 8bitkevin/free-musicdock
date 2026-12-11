import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/domain/error'
import { PlaybackEngine, type AudioEventType, type AudioPort, type PlaybackEvent, type StreamResolverPort } from '../../src/domain/playback/engine'
import { Queue } from '../../src/domain/playback/queue'
import type { StreamRequest, Timer, TimerHandle } from '../../src/domain/playback/resolver'
import type { Quality, StreamResult, TrackRef } from '../../src/domain/sources/provider'

interface TestTrack extends TrackRef {
  id: string
  source: string
}

const tracks = (...ids: string[]): TestTrack[] => ids.map(id => ({ id, source: 'p1' }))

const streamResult = (id: string): StreamResult => ({
  url: `https://cdn.example/${id}.mp3`,
  providerId: 'p1',
  quality: '128k',
  expiresAt: 0,
})

const flush = async(): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

const waitUntil = async(predicate: () => boolean, attempts = 30): Promise<void> => {
  for (let index = 0; index < attempts; index += 1) {
    if (predicate()) return
    await flush()
  }
  throw new Error('condition not met')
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

type Deferred<T> = ReturnType<typeof deferred<T>>

class FakeResolver implements StreamResolverPort {
  readonly requests: StreamRequest[] = []
  behavior: (request: StreamRequest) => Promise<StreamResult> = async request => streamResult(request.track.id)

  resolve(request: StreamRequest): Promise<StreamResult> {
    this.requests.push(request)
    return this.behavior(request)
  }
}

class FakeAudio implements AudioPort {
  loadedUrl = ''
  playCount = 0
  pauseCount = 0
  readonly seeks: number[] = []
  readonly volumes: number[] = []
  readonly mutedValues: boolean[] = []
  readonly rates: number[] = []
  position = 0
  duration = 180
  paused = true
  playError: Error | null = null
  private readonly listeners = new Map<AudioEventType, Set<() => void>>()

  load(url: string): void {
    this.loadedUrl = url
  }

  async play(): Promise<void> {
    this.playCount += 1
    if (this.playError) throw this.playError
    this.paused = false
  }

  pause(): void {
    this.pauseCount += 1
    this.paused = true
  }

  seek(seconds: number): void {
    this.seeks.push(seconds)
    this.position = seconds
  }

  setVolume(volume: number): void {
    this.volumes.push(volume)
  }

  setMuted(muted: boolean): void {
    this.mutedValues.push(muted)
  }

  setPlaybackRate(rate: number): void {
    this.rates.push(rate)
  }

  on(type: AudioEventType, listener: () => void): () => void {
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

  emit(type: AudioEventType): void {
    const bucket = this.listeners.get(type)
    if (!bucket) return
    for (const listener of [...bucket]) listener()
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

  get delays(): number[] {
    return this.tasks.map(task => task.delayMs)
  }
}

interface EngineHarness {
  engine: PlaybackEngine<TestTrack>
  queue: Queue<TestTrack>
  resolver: FakeResolver
  audio: FakeAudio
  timer: ManualTimer
  events: Array<PlaybackEvent<TestTrack>>
}

const createHarness = (options: {
  items?: TestTrack[]
  mode?: 'listLoop' | 'singleLoop' | 'random' | 'sequential'
  currentIndex?: number
  quality?: Quality
  autoSkipOnError?: boolean
  maxRetries?: number
  now?: () => number
} = {}): EngineHarness => {
  const queue = new Queue<TestTrack>({
    items: options.items ?? tracks('a', 'b', 'c'),
    mode: options.mode ?? 'listLoop',
    currentIndex: options.currentIndex,
  })
  const resolver = new FakeResolver()
  const audio = new FakeAudio()
  const timer = new ManualTimer()
  const engine = new PlaybackEngine<TestTrack>({
    queue,
    resolver,
    audio,
    timer,
    quality: options.quality ?? '128k',
    autoSkipOnError: options.autoSkipOnError ?? true,
    maxRetries: options.maxRetries ?? 1,
    now: options.now ?? (() => 0),
  })
  const events: Array<PlaybackEvent<TestTrack>> = []
  engine.on(event => events.push(event))
  return { engine, queue, resolver, audio, timer, events }
}

const states = (events: Array<PlaybackEvent<TestTrack>>): string[] =>
  events.filter(event => event.type === 'state').map(event => (event.type === 'state' ? event.state : ''))

const errors = (events: Array<PlaybackEvent<TestTrack>>): AppError[] =>
  events.filter(event => event.type === 'error').map(event => (event.type === 'error' ? event.error : new AppError({ code: 'INTERNAL' })))

describe('PlaybackEngine 状态机', () => {
  it('play 依次进入 resolving → loading → playing 并加载首曲', async() => {
    const harness = createHarness()
    await harness.engine.play()

    expect(harness.engine.state).toBe('playing')
    expect(harness.engine.track?.id).toBe('a')
    expect(harness.audio.loadedUrl).toBe('https://cdn.example/a.mp3')
    expect(harness.audio.playCount).toBe(1)
    expect(states(harness.events)).toEqual(['resolving', 'loading', 'playing'])
    expect(harness.resolver.requests[0]?.quality).toBe('128k')
  })

  it('play → pause → play 只解析一次并恢复播放', async() => {
    const harness = createHarness()
    await harness.engine.play()
    harness.engine.pause()

    expect(harness.engine.state).toBe('paused')
    expect(harness.audio.pauseCount).toBe(1)

    await harness.engine.play()
    expect(harness.engine.state).toBe('playing')
    expect(harness.audio.playCount).toBe(2)
    expect(harness.resolver.requests).toHaveLength(1)
  })

  it('手动 next / previous 切换曲目', async() => {
    const harness = createHarness()
    await harness.engine.play()
    await harness.engine.next()
    expect(harness.engine.track?.id).toBe('b')

    await harness.engine.previous()
    expect(harness.engine.track?.id).toBe('a')
  })

  it('stop 回到 idle、清空曲目并复位进度', async() => {
    const harness = createHarness()
    await harness.engine.play()
    harness.engine.stop()

    expect(harness.engine.state).toBe('idle')
    expect(harness.engine.track).toBeNull()
    expect(harness.audio.pauseCount).toBeGreaterThanOrEqual(1)
    expect(harness.audio.seeks).toContain(0)
  })

  it('暂停在解析阶段后再次 play 会重新解析', async() => {
    const harness = createHarness()
    const pending = deferred<StreamResult>()
    harness.resolver.behavior = () => pending.promise

    const playing = harness.engine.play()
    await flush()
    expect(harness.engine.state).toBe('resolving')

    harness.engine.pause()
    expect(harness.engine.state).toBe('paused')
    pending.resolve(streamResult('a'))
    await playing
    expect(harness.engine.state).toBe('paused')

    harness.resolver.behavior = async request => streamResult(request.track.id)
    await harness.engine.play()
    expect(harness.engine.state).toBe('playing')
    expect(harness.resolver.requests).toHaveLength(2)
  })

  it('单曲循环自动重播，手动 next 跳过', async() => {
    const repeat = createHarness({ items: tracks('a', 'b'), mode: 'singleLoop', currentIndex: 0 })
    await repeat.engine.play()
    repeat.audio.emit('ended')
    await waitUntil(() => repeat.engine.state === 'playing' && repeat.resolver.requests.length === 2)
    expect(repeat.engine.track?.id).toBe('a')
    expect(repeat.engine.state).toBe('playing')

    const skip = createHarness({ items: tracks('a', 'b'), mode: 'singleLoop', currentIndex: 0 })
    await skip.engine.play()
    await skip.engine.next()
    expect(skip.engine.track?.id).toBe('b')
  })
})

describe('PlaybackEngine 自动切歌', () => {
  it('列表循环播放结束后自动下一首', async() => {
    const harness = createHarness({ items: tracks('a', 'b'), mode: 'listLoop' })
    await harness.engine.play()
    harness.audio.emit('ended')
    await waitUntil(() => harness.engine.state === 'playing' && harness.engine.track?.id === 'b')
    expect(harness.engine.state).toBe('playing')
  })

  it('顺序模式最后一首结束后回到 idle', async() => {
    const harness = createHarness({ items: tracks('a'), mode: 'sequential' })
    await harness.engine.play()
    harness.audio.emit('ended')
    await waitUntil(() => harness.engine.state === 'idle')
    expect(harness.engine.track).toBeNull()
  })
})

describe('PlaybackEngine 错误与重试', () => {
  it('可重试错误等待退避后重试成功', async() => {
    const harness = createHarness({ autoSkipOnError: false, maxRetries: 1 })
    let calls = 0
    harness.resolver.behavior = async request => {
      calls += 1
      if (calls === 1) throw new AppError({ code: 'NETWORK', message: 'boom' })
      return streamResult(request.track.id)
    }

    const playing = harness.engine.play()
    await flush()
    expect(harness.timer.delays).toContain(500)
    harness.timer.runPending()
    await playing

    expect(harness.resolver.requests).toHaveLength(2)
    expect(harness.engine.state).toBe('playing')
  })

  it('重试耗尽后按配置自动跳过', async() => {
    const harness = createHarness({ items: tracks('a', 'b'), maxRetries: 0, autoSkipOnError: true })
    harness.resolver.behavior = async request => {
      if (request.track.id === 'a') throw new AppError({ code: 'NETWORK', message: 'boom' })
      return streamResult(request.track.id)
    }

    await harness.engine.play()
    await waitUntil(() => harness.engine.state === 'playing' && harness.engine.track?.id === 'b')
    expect(errors(harness.events).map(error => error.code)).toEqual(['NETWORK'])
  })

  it('自动跳过关闭时进入 error 状态', async() => {
    const harness = createHarness({ maxRetries: 0, autoSkipOnError: false })
    harness.resolver.behavior = async() => {
      throw new AppError({ code: 'NETWORK', message: 'boom' })
    }

    await harness.engine.play()

    expect(harness.engine.state).toBe('error')
    expect(harness.engine.lastError?.code).toBe('NETWORK')
  })

  it('SOURCE_EXHAUSTED 与 PERMISSION 不自动跳过', async() => {
    const exhausted = createHarness({ autoSkipOnError: true })
    exhausted.resolver.behavior = async() => {
      throw new AppError({ code: 'SOURCE_EXHAUSTED', message: 'all failed' })
    }
    await exhausted.engine.play()
    expect(exhausted.engine.state).toBe('error')

    const permission = createHarness({ autoSkipOnError: true })
    permission.resolver.behavior = async() => {
      throw new AppError({ code: 'PERMISSION', message: 'denied' })
    }
    await permission.engine.play()
    expect(permission.engine.state).toBe('error')
  })

  it('音频元素 NotSupportedError 归类为 UNSUPPORTED 并自动跳过', async() => {
    const harness = createHarness({ items: tracks('a', 'b'), autoSkipOnError: true })
    const error = new Error('unsupported codec')
    error.name = 'NotSupportedError'

    let first = true
    harness.audio.play = async(): Promise<void> => {
      harness.audio.playCount += 1
      if (first) {
        first = false
        throw error
      }
      harness.audio.paused = false
    }

    await harness.engine.play()
    await waitUntil(() => harness.engine.state === 'playing' && harness.engine.track?.id === 'b')
    expect(errors(harness.events)[0]?.code).toBe('UNSUPPORTED')
  })
})

describe('PlaybackEngine 取消与快速切歌', () => {
  it('stop 会取消进行中的解析且不产生错误', async() => {
    const harness = createHarness()
    const pending = deferred<StreamResult>()
    harness.resolver.behavior = () => pending.promise

    const playing = harness.engine.play()
    await flush()
    harness.engine.stop()
    pending.resolve(streamResult('a'))
    await playing

    expect(harness.engine.state).toBe('idle')
    expect(errors(harness.events)).toHaveLength(0)
  })

  it('快速切歌 5 次只有最后一次生效', async() => {
    const harness = createHarness({ items: tracks('a', 'b', 'c', 'd', 'e') })
    const pending: Array<Deferred<StreamResult>> = []
    harness.resolver.behavior = () => {
      const task = deferred<StreamResult>()
      pending.push(task)
      return task.promise
    }

    const plays = [harness.engine.play()]
    await flush()
    for (let index = 0; index < 4; index += 1) {
      plays.push(harness.engine.next())
      await flush()
    }

    expect(pending).toHaveLength(5)
    pending.forEach((task, index) => task.resolve(streamResult('track-' + String(index))))
    await Promise.all(plays)
    await waitUntil(() => harness.engine.state === 'playing')

    expect(harness.engine.track?.id).toBe('e')
    expect(harness.engine.state).toBe('playing')
    expect(errors(harness.events)).toHaveLength(0)
  })

  it('dispose 后音频事件不再触发解析', async() => {
    const harness = createHarness()
    await harness.engine.play()
    harness.engine.dispose()
    harness.audio.emit('ended')
    await flush()

    expect(harness.resolver.requests).toHaveLength(1)
  })
})

describe('PlaybackEngine 进度与代理控制', () => {
  it('progress 按间隔节流', async() => {
    let clock = 0
    const harness = createHarness({ now: () => clock })
    await harness.engine.play()
    const progress = () => harness.events.filter(event => event.type === 'progress')
    expect(progress()).toHaveLength(1)

    harness.audio.position = 10
    clock = 500
    harness.audio.emit('timeupdate')
    expect(progress()).toHaveLength(1)

    clock = 1000
    harness.audio.emit('timeupdate')
    expect(progress()).toHaveLength(2)
    expect(progress()[1]).toMatchObject({ positionMs: 10_000, durationMs: 180_000 })

    clock = 1500
    harness.audio.emit('timeupdate')
    expect(progress()).toHaveLength(2)

    clock = 2000
    harness.audio.emit('timeupdate')
    expect(progress()).toHaveLength(3)
  })

  it('seek 使用毫秒并钳制到时长', async() => {
    const harness = createHarness()
    await harness.engine.play()

    harness.engine.seek(42_000)
    expect(harness.audio.seeks.at(-1)).toBe(42)
    harness.engine.seek(500_000)
    expect(harness.audio.seeks.at(-1)).toBe(180)
    harness.engine.seek(-1)
    expect(harness.audio.seeks.at(-1)).toBe(0)
  })

  it('播放位置恢复传入 seek', async() => {
    const harness = createHarness()
    await harness.engine.play({ startAtMs: 42_000 })

    expect(harness.audio.seeks[0]).toBe(42)
    expect(harness.audio.playCount).toBe(1)
  })

  it('音量、静音与变速转发到音频层', async() => {
    const harness = createHarness()
    harness.engine.setVolume(0.4)
    harness.engine.setMuted(true)
    harness.engine.setPlaybackRate(1.5)

    expect(harness.audio.volumes).toEqual([0.4])
    expect(harness.audio.mutedValues).toEqual([true])
    expect(harness.audio.rates).toEqual([1.5])
  })
})
