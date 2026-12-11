/**
 * 播放引擎状态机。
 *
 * 纯 TypeScript：音频、解析器、队列、计时器均通过接口注入。
 * 状态迁移只由显式方法或音频事件触发，不在 setTimeout 中直接改状态。
 */

import { AppError, toAppError, type AppErrorCode } from '../error'
import { systemTimer, type Timer, type TimerHandle } from '../timer'
import type { Quality, StreamResult, TrackRef } from '../sources/provider'
import type { StreamRequest } from './resolver'

export type PlayerState = 'idle' | 'resolving' | 'loading' | 'playing' | 'paused' | 'error'

export type AudioEventType = 'timeupdate' | 'ended' | 'error'

export interface AudioPort {
  load(url: string): void
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  setVolume(volume: number): void
  setMuted(muted: boolean): void
  setPlaybackRate(rate: number): void
  readonly position: number
  readonly duration: number
  readonly paused: boolean
  on(type: AudioEventType, listener: () => void): () => void
}

export interface PlaybackQueue<T extends TrackRef = TrackRef> {
  readonly current: T | null
  next(options?: { ignoreSingleLoop?: boolean }): T | null
  previous(): T | null
}

export interface StreamResolverPort {
  resolve(request: StreamRequest): Promise<StreamResult>
}

export type PlaybackEvent<T extends TrackRef = TrackRef> =
  | { type: 'state'; state: PlayerState }
  | { type: 'track'; track: T | null }
  | { type: 'progress'; positionMs: number; durationMs: number }
  | { type: 'error'; error: AppError }

export interface PlayOptions {
  /** 恢复播放位置，毫秒；仅在本次重新加载时生效。 */
  startAtMs?: number
}

export interface PlaybackEngineOptions<T extends TrackRef> {
  queue: PlaybackQueue<T>
  resolver: StreamResolverPort
  audio: AudioPort
  timer?: Timer
  now?: () => number
  quality?: Quality
  /** 失败且可跳过时自动下一首，默认开启。 */
  autoSkipOnError?: boolean
  /** 可重试错误的最大重试次数，默认 1。 */
  maxRetries?: number
  /** 指数退避基数，默认 500 ms。 */
  retryBaseDelayMs?: number
  /** progress 事件节流，默认 1000 ms。 */
  progressIntervalMs?: number
}

const AUTO_SKIP_CODES: ReadonlySet<AppErrorCode> = new Set([
  'NETWORK',
  'TIMEOUT',
  'NOT_FOUND',
  'UNSUPPORTED',
  'DECODER',
])

const classifyAudioError = (error: unknown): AppError => {
  if (error instanceof AppError) return error
  if (error instanceof Error) {
    switch (error.name) {
      case 'AbortError':
        return new AppError({ code: 'CANCELLED', message: error.message, cause: error, retryable: false })
      case 'NotAllowedError':
        return new AppError({ code: 'PERMISSION', message: error.message, cause: error })
      case 'NotSupportedError':
        return new AppError({ code: 'UNSUPPORTED', message: error.message, cause: error })
      default:
        return new AppError({ code: 'DECODER', message: error.message, cause: error })
    }
  }
  return toAppError(error)
}

export class PlaybackEngine<T extends TrackRef = TrackRef> {
  private readonly queue: PlaybackQueue<T>
  private readonly resolver: StreamResolverPort
  private readonly audio: AudioPort
  private readonly timer: Timer
  private readonly now: () => number
  private readonly maxRetries: number
  private readonly retryBaseDelayMs: number
  private readonly progressIntervalMs: number
  private readonly listeners = new Set<(event: PlaybackEvent<T>) => void>()
  private readonly unsubscribers: Array<() => void> = []
  private stateValue: PlayerState = 'idle'
  private trackValue: T | null = null
  private qualityValue: Quality
  private autoSkipValue: boolean
  private loaded = false
  private sequence = 0
  private pending: { sequence: number; controller: AbortController } | null = null
  private lastProgressAt = Number.NEGATIVE_INFINITY
  private lastErrorValue: AppError | null = null
  private disposed = false

  constructor(options: PlaybackEngineOptions<T>) {
    this.queue = options.queue
    this.resolver = options.resolver
    this.audio = options.audio
    this.timer = options.timer ?? systemTimer
    this.now = options.now ?? Date.now
    this.qualityValue = options.quality ?? '128k'
    this.autoSkipValue = options.autoSkipOnError ?? true
    this.maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 1))
    this.retryBaseDelayMs = Math.max(0, options.retryBaseDelayMs ?? 500)
    this.progressIntervalMs = Math.max(0, options.progressIntervalMs ?? 1000)

    this.unsubscribers.push(
      this.audio.on('timeupdate', () => this.emitProgress()),
      this.audio.on('ended', () => this.handleEnded()),
      this.audio.on('error', () => this.handleMediaError()),
    )
  }

  get state(): PlayerState {
    return this.stateValue
  }

  get track(): T | null {
    return this.trackValue
  }

  get quality(): Quality {
    return this.qualityValue
  }

  get autoSkipOnError(): boolean {
    return this.autoSkipValue
  }

  get lastError(): AppError | null {
    return this.lastErrorValue
  }

  get positionMs(): number {
    const position = this.audio.position
    return Number.isFinite(position) && position > 0 ? Math.round(position * 1000) : 0
  }

  get durationMs(): number {
    const duration = this.audio.duration
    return Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : 0
  }

  on(listener: (event: PlaybackEvent<T>) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setQuality(quality: Quality): void {
    this.qualityValue = quality
  }

  setAutoSkipOnError(enabled: boolean): void {
    this.autoSkipValue = enabled
  }

  async play(options: PlayOptions = {}): Promise<void> {
    if (this.disposed) return
    if (this.stateValue === 'playing' || this.stateValue === 'resolving' || this.stateValue === 'loading') return

    if (this.stateValue === 'paused' && this.trackValue && this.loaded) {
      try {
        await this.audio.play()
        if (this.disposed || this.stateValue !== 'paused' || !this.trackValue) return
        this.setState('playing')
        this.emitProgress(true)
      } catch (error) {
        this.handleFailure(classifyAudioError(error))
      }
      return
    }

    const track = this.trackValue ?? this.queue.current ?? this.queue.next()
    if (!track) {
      this.setState('idle')
      return
    }
    await this.loadTrack(track, options.startAtMs)
  }

  pause(): void {
    if (this.stateValue === 'idle' || this.stateValue === 'error') return
    this.sequence += 1
    this.cancelPending()
    this.audio.pause()
    this.setState('paused')
  }

  stop(): void {
    this.sequence += 1
    this.cancelPending()
    this.audio.pause()
    this.audio.seek(0)
    this.loaded = false
    this.trackValue = null
    this.lastErrorValue = null
    this.setState('idle')
    this.emitTrack()
    this.lastProgressAt = Number.NEGATIVE_INFINITY
  }

  async next(): Promise<void> {
    if (this.disposed) return
    const track = this.queue.next({ ignoreSingleLoop: true })
    if (!track) {
      this.stop()
      return
    }
    await this.loadTrack(track)
  }

  async previous(): Promise<void> {
    if (this.disposed) return
    const track = this.queue.previous()
    if (!track) {
      this.stop()
      return
    }
    await this.loadTrack(track)
  }

  seek(positionMs: number): void {
    const duration = this.durationMs
    const max = duration > 0 ? duration : positionMs
    const target = Math.min(Math.max(0, positionMs), max)
    this.audio.seek(target / 1000)
    this.emitProgress(true)
  }

  setVolume(volume: number): void {
    this.audio.setVolume(volume)
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted)
  }

  setPlaybackRate(rate: number): void {
    this.audio.setPlaybackRate(rate)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.sequence += 1
    this.cancelPending()
    this.audio.pause()
    for (const unsubscribe of this.unsubscribers) unsubscribe()
    this.unsubscribers.length = 0
    this.listeners.clear()
  }

  private async loadTrack(track: T, startAtMs?: number): Promise<void> {
    if (this.disposed) return
    this.cancelPending()
    const sequence = ++this.sequence
    const controller = new AbortController()
    this.pending = { sequence, controller }
    this.trackValue = track
    this.loaded = false
    this.lastErrorValue = null
    this.setState('resolving')
    this.emitTrack()

    await this.attemptLoad(track, `playback-${sequence}`, sequence, controller, startAtMs, 0)
  }

  private async attemptLoad(
    track: T,
    requestId: string,
    sequence: number,
    controller: AbortController,
    startAtMs: number | undefined,
    attempt: number,
  ): Promise<void> {
    try {
      const result = await this.resolver.resolve({
        requestId,
        track,
        quality: this.qualityValue,
        signal: controller.signal,
      })
      if (!this.isCurrent(sequence)) return

      this.setState('loading')
      this.audio.load(result.url)
      if (startAtMs !== undefined && startAtMs > 0) this.audio.seek(startAtMs / 1000)
      await this.audio.play()
      if (!this.isCurrent(sequence)) return

      this.loaded = true
      this.clearPending(sequence)
      this.setState('playing')
      this.emitProgress(true)
    } catch (error) {
      if (!this.isCurrent(sequence)) return
      const appError = classifyAudioError(error)
      if (appError.code === 'CANCELLED') return

      if (appError.retryable && attempt < this.maxRetries) {
        await this.wait(this.retryBaseDelayMs * 2 ** attempt, controller.signal)
        if (!this.isCurrent(sequence) || controller.signal.aborted) return
        await this.attemptLoad(track, requestId, sequence, controller, startAtMs, attempt + 1)
        return
      }

      this.clearPending(sequence)
      this.handleFailure(appError)
    }
  }

  private handleEnded(): void {
    if (this.disposed) return
    if (this.stateValue !== 'playing' && this.stateValue !== 'loading') return
    const next = this.queue.next()
    if (!next) {
      this.trackValue = null
      this.loaded = false
      this.setState('idle')
      this.emitTrack()
      return
    }
    void this.loadTrack(next)
  }

  private handleMediaError(): void {
    if (this.disposed) return
    if (this.stateValue === 'idle' || this.stateValue === 'error') return
    this.sequence += 1
    this.cancelPending()
    this.handleFailure(new AppError({ code: 'DECODER', message: 'audio element error' }))
  }

  private handleFailure(error: AppError): void {
    if (error.code === 'CANCELLED') return
    this.lastErrorValue = error
    this.emit({ type: 'error', error })
    if (this.autoSkipValue && AUTO_SKIP_CODES.has(error.code)) {
      void this.autoSkip()
      return
    }
    this.setState('error')
  }

  private async autoSkip(): Promise<void> {
    const next = this.queue.next({ ignoreSingleLoop: true })
    if (!next) {
      this.trackValue = null
      this.loaded = false
      this.setState('idle')
      this.emitTrack()
      return
    }
    await this.loadTrack(next)
  }

  private emitProgress(force = false): void {
    const now = this.now()
    if (!force && now - this.lastProgressAt < this.progressIntervalMs) return
    this.lastProgressAt = now
    this.emit({ type: 'progress', positionMs: this.positionMs, durationMs: this.durationMs })
  }

  private wait(delayMs: number, signal: AbortSignal): Promise<void> {
    return new Promise(resolve => {
      if (this.disposed || signal.aborted) {
        resolve()
        return
      }
      let settled = false
      let handle: TimerHandle | null = null
      const finish = (): void => {
        if (settled) return
        settled = true
        handle?.cancel()
        signal.removeEventListener('abort', onAbort)
        resolve()
      }
      const onAbort = (): void => {
        finish()
      }
      handle = this.timer.setTimeout(finish, delayMs)
      signal.addEventListener('abort', onAbort)
    })
  }

  private cancelPending(): void {
    if (!this.pending) return
    this.pending.controller.abort()
    this.pending = null
  }

  private clearPending(sequence: number): void {
    if (this.pending?.sequence === sequence) this.pending = null
  }

  private isCurrent(sequence: number): boolean {
    return !this.disposed && sequence === this.sequence
  }

  private setState(state: PlayerState): void {
    if (this.stateValue === state) return
    this.stateValue = state
    this.emit({ type: 'state', state })
  }

  private emitTrack(): void {
    this.emit({ type: 'track', track: this.trackValue })
  }

  private emit(event: PlaybackEvent<T>): void {
    for (const listener of this.listeners) listener(event)
  }
}
