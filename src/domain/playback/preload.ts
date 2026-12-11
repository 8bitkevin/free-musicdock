/**
 * 预加载与无缝切歌。
 *
 * 纯 TypeScript：解析器、音频元素、计时器均注入。
 * Preloader 在剩余 15 s 时解析并验证下一曲；CrossfadeController 用双通道淡入淡出。
 */

import { systemTimer, type Timer, type TimerHandle } from '../timer'
import type { Quality, StreamResult, TrackRef } from '../sources/provider'
import type { StreamResolverPort } from './engine'

export const DEFAULT_PRELOAD_LEAD_MS = 15_000
export const DEFAULT_PRELOAD_TIMEOUT_MS = 5_000
export const DEFAULT_PRELOAD_TTL_MS = 60_000
export const DEFAULT_PRELOAD_CACHE_LIMIT = 5
export const DEFAULT_FADE_MS = 60
export const DEFAULT_FADE_STEPS = 6

export interface PreloadAudioPort {
  load(url: string): void
  destroy(): void
  on(type: 'canplay' | 'error', listener: () => void): () => void
}

export interface PreloadEntry {
  trackId: string
  source: string
  quality: Quality
  result: StreamResult
  verifiedAt: number
  expiresAt: number
}

export interface PreloaderOptions {
  resolver: StreamResolverPort
  createElement: () => PreloadAudioPort
  quality: Quality
  timer?: Timer
  now?: () => number
  leadTimeMs?: number
  timeoutMs?: number
  ttlMs?: number
  cacheLimit?: number
}

const cacheKey = (track: TrackRef, quality: Quality): string =>
  `${track.id}:${track.source}:${quality}`

export class Preloader {
  private readonly resolver: StreamResolverPort
  private readonly createElement: () => PreloadAudioPort
  private readonly timer: Timer
  private readonly now: () => number
  private readonly leadTimeMs: number
  private readonly timeoutMs: number
  private readonly ttlMs: number
  private readonly cacheLimit: number
  private readonly cache = new Map<string, PreloadEntry>()
  private qualityValue: Quality
  private inFlight: { key: string; controller: AbortController } | null = null
  private sequence = 0
  private disposed = false

  constructor(options: PreloaderOptions) {
    this.resolver = options.resolver
    this.createElement = options.createElement
    this.timer = options.timer ?? systemTimer
    this.now = options.now ?? Date.now
    this.qualityValue = options.quality
    this.leadTimeMs = Math.max(0, options.leadTimeMs ?? DEFAULT_PRELOAD_LEAD_MS)
    this.timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_PRELOAD_TIMEOUT_MS)
    this.ttlMs = Math.max(1, options.ttlMs ?? DEFAULT_PRELOAD_TTL_MS)
    this.cacheLimit = Math.max(1, options.cacheLimit ?? DEFAULT_PRELOAD_CACHE_LIMIT)
  }

  get quality(): Quality {
    return this.qualityValue
  }

  get pendingKey(): string | null {
    return this.inFlight?.key ?? null
  }

  get size(): number {
    return this.cache.size
  }

  setQuality(quality: Quality): void {
    if (this.qualityValue === quality) return
    this.qualityValue = quality
    this.clear()
  }

  /** 剩余时长进入预加载窗口时启动；返回是否真的发起了新任务。 */
  maybePreload(next: TrackRef | null, positionMs: number, durationMs: number): boolean {
    if (this.disposed || !next || durationMs <= 0) return false
    const remaining = durationMs - positionMs
    if (remaining <= 0 || remaining > this.leadTimeMs) return false
    return this.preload(next)
  }

  preload(track: TrackRef): boolean {
    if (this.disposed) return false
    const key = cacheKey(track, this.qualityValue)
    if (this.cache.has(key)) return false
    if (this.inFlight) {
      if (this.inFlight.key === key) return false
      this.inFlight.controller.abort()
      this.inFlight = null
    }

    const controller = new AbortController()
    this.inFlight = { key, controller }
    void this.run(track, key, controller)
    return true
  }

  peek(track: TrackRef): StreamResult | null {
    const key = cacheKey(track, this.qualityValue)
    const entry = this.cache.get(key)
    if (!entry) return null
    if (entry.expiresAt > 0 && entry.expiresAt <= this.now()) {
      this.cache.delete(key)
      return null
    }
    return entry.result
  }

  /** 取出并移除缓存；切歌成功后调用。 */
  take(track: TrackRef): StreamResult | null {
    const key = cacheKey(track, this.qualityValue)
    const entry = this.cache.get(key)
    if (!entry) return null
    this.cache.delete(key)
    if (entry.expiresAt > 0 && entry.expiresAt <= this.now()) return null
    return entry.result
  }

  invalidate(track: TrackRef): void {
    this.cache.delete(cacheKey(track, this.qualityValue))
  }

  clear(): void {
    this.inFlight?.controller.abort()
    this.inFlight = null
    this.cache.clear()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
  }

  private async run(track: TrackRef, key: string, controller: AbortController): Promise<void> {
    const sequence = ++this.sequence
    try {
      const result = await this.resolver.resolve({
        requestId: `preload-${sequence}`,
        track,
        quality: this.qualityValue,
        signal: controller.signal,
      })
      if (this.disposed || controller.signal.aborted) return

      const verified = await this.verify(result.url, controller.signal)
      if (!verified || this.disposed || controller.signal.aborted) return

      const now = this.now()
      this.cache.set(key, {
        trackId: track.id,
        source: track.source,
        quality: this.qualityValue,
        result,
        verifiedAt: now,
        expiresAt: result.expiresAt > 0 ? result.expiresAt : now + this.ttlMs,
      })
      this.trim()
    } catch {
      // 预加载失败不阻塞当前播放；切歌时由 Resolver 重新解析
    } finally {
      if (this.inFlight?.controller === controller) this.inFlight = null
    }
  }

  private verify(url: string, signal: AbortSignal): Promise<boolean> {
    return new Promise(resolve => {
      const element = this.createElement()
      let settled = false
      let handle: TimerHandle | null = null
      let offCanPlay: () => void = () => {}
      let offError: () => void = () => {}

      const finish = (value: boolean): void => {
        if (settled) return
        settled = true
        handle?.cancel()
        offCanPlay()
        offError()
        signal.removeEventListener('abort', onAbort)
        element.destroy()
        resolve(value)
      }
      const onAbort = (): void => {
        finish(false)
      }

      offCanPlay = element.on('canplay', () => finish(true))
      offError = element.on('error', () => finish(false))
      handle = this.timer.setTimeout(() => finish(false), this.timeoutMs)
      if (signal.aborted) {
        finish(false)
        return
      }
      signal.addEventListener('abort', onAbort)

      try {
        element.load(url)
      } catch {
        finish(false)
      }
    })
  }

  private trim(): void {
    while (this.cache.size > this.cacheLimit) {
      const oldest = [...this.cache.entries()].sort((a, b) => a[1].verifiedAt - b[1].verifiedAt)[0]
      if (!oldest) return
      this.cache.delete(oldest[0])
    }
  }
}

export interface FadeChannel {
  load(url: string): void
  play(): Promise<void>
  pause(): void
  setVolume(volume: number): void
}

export interface CrossfadeOptions {
  active: FadeChannel
  inactive: FadeChannel
  timer?: Timer
  fadeMs?: number
  steps?: number
}

export interface CrossfadeResult {
  ok: boolean
  faded: boolean
  channel: FadeChannel
}

export class CrossfadeController {
  private activeChannel: FadeChannel
  private idleChannel: FadeChannel
  private readonly timer: Timer
  private readonly fadeMs: number
  private readonly steps: number
  private generation = 0
  private fadingValue = false
  private disposed = false

  constructor(options: CrossfadeOptions) {
    this.activeChannel = options.active
    this.idleChannel = options.inactive
    this.timer = options.timer ?? systemTimer
    this.fadeMs = Math.max(0, options.fadeMs ?? DEFAULT_FADE_MS)
    this.steps = Math.max(1, Math.floor(options.steps ?? DEFAULT_FADE_STEPS))
  }

  get active(): FadeChannel {
    return this.activeChannel
  }

  get fading(): boolean {
    return this.fadingValue
  }

  /**
   * 切换到新 URL。播放失败时保留旧通道继续播放，返回 ok=false 由上层重新解析。
   */
  async switchTo(url: string, options: { fadeMs?: number } = {}): Promise<CrossfadeResult> {
    if (this.disposed) return { ok: false, faded: false, channel: this.activeChannel }

    this.fadingValue = true
    const generation = ++this.generation
    const outgoing = this.activeChannel
    const incoming = this.idleChannel
    incoming.load(url)
    incoming.setVolume(0)

    const abort = (): CrossfadeResult => {
      this.fadingValue = false
      incoming.pause()
      incoming.setVolume(0)
      outgoing.setVolume(1)
      return { ok: false, faded: false, channel: outgoing }
    }
    const cancelled = (): CrossfadeResult => {
      this.fadingValue = false
      return { ok: false, faded: false, channel: outgoing }
    }

    try {
      await incoming.play()
    } catch {
      return abort()
    }
    if (this.disposed || generation !== this.generation) return cancelled()

    const fadeMs = Math.max(0, options.fadeMs ?? this.fadeMs)
    const steps = fadeMs === 0 ? 1 : this.steps
    const stepMs = Math.max(1, Math.round(fadeMs / steps))

    for (let step = 1; step <= steps; step += 1) {
      if (fadeMs > 0) await this.wait(stepMs)
      if (this.disposed || generation !== this.generation) return cancelled()
      const ratio = step / steps
      outgoing.setVolume(1 - ratio)
      incoming.setVolume(ratio)
    }

    outgoing.pause()
    outgoing.setVolume(0)
    incoming.setVolume(1)
    this.activeChannel = incoming
    this.idleChannel = outgoing
    this.generation += 1
    this.fadingValue = false
    return { ok: true, faded: fadeMs > 0, channel: incoming }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.generation += 1
    this.fadingValue = false
    this.activeChannel.pause()
    this.idleChannel.pause()
  }

  private wait(delayMs: number): Promise<void> {
    return new Promise(resolve => {
      this.timer.setTimeout(() => resolve(), delayMs)
    })
  }
}
