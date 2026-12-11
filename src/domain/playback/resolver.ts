/**
 * 流地址解析器。
 *
 * 流程：缓存 → 按优先级遍历 Provider → URL 校验 → 写缓存。
 * 纯 TypeScript：不 import Node/DOM；计时器、探活与缓存均由调用方注入。
 */

import { AppError, toAppError } from '../error'
import { systemTimer, type Timer } from '../timer'
import type { MusicProvider, Quality, StreamResult, TrackRef } from '../sources/provider'
import type { SourceRegistry } from '../sources/registry'

export type { Timer, TimerHandle } from '../timer'

export const DEFAULT_PROVIDER_TIMEOUT_MS = 3000
export const DEFAULT_VALIDATION_TIMEOUT_MS = 2000
export const DEFAULT_MAX_URL_LENGTH = 4096

const MIN_URL_LENGTH = 8

export interface StreamCacheEntry {
  url: string
  providerId: string
  quality: Quality
  expiresAt: number
}

export interface StreamCache {
  get(
    track: TrackRef,
    providerId: string,
    quality: Quality,
  ): StreamCacheEntry | null | Promise<StreamCacheEntry | null>
  set(
    track: TrackRef,
    providerId: string,
    quality: Quality,
    entry: StreamCacheEntry,
  ): void | Promise<void>
}

export type StreamUrlProbe = (url: string, signal: AbortSignal) => Promise<boolean>

export interface StreamRequest {
  requestId: string
  track: TrackRef
  quality: Quality
  signal: AbortSignal
  /** 优先尝试的 Provider；仍会在失败后继续其它源。 */
  preferredProviderId?: string
}

export interface StreamResolverOptions {
  providers: SourceRegistry
  cache?: StreamCache
  /** 可选 HEAD 探活；未提供时只做协议与长度校验。 */
  probe?: StreamUrlProbe
  timer?: Timer
  now?: () => number
  providerTimeoutMs?: number
  validationTimeoutMs?: number
  maxUrlLength?: number
}

export const isValidStreamUrl = (url: unknown, maxLength = DEFAULT_MAX_URL_LENGTH): boolean => {
  if (typeof url !== 'string') return false
  if (url.length < MIN_URL_LENGTH || url.length > maxLength) return false
  return /^https?:\/\//i.test(url)
}

export class StreamResolver {
  private readonly providers: SourceRegistry
  private readonly cache: StreamCache | undefined
  private readonly probe: StreamUrlProbe | undefined
  private readonly timer: Timer
  private readonly now: () => number
  private readonly providerTimeoutMs: number
  private readonly validationTimeoutMs: number
  private readonly maxUrlLength: number
  private latestRequestId: string | null = null

  constructor(options: StreamResolverOptions) {
    this.providers = options.providers
    this.cache = options.cache
    this.probe = options.probe
    this.timer = options.timer ?? systemTimer
    this.now = options.now ?? Date.now
    this.providerTimeoutMs = options.providerTimeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS
    this.validationTimeoutMs = options.validationTimeoutMs ?? DEFAULT_VALIDATION_TIMEOUT_MS
    this.maxUrlLength = options.maxUrlLength ?? DEFAULT_MAX_URL_LENGTH
  }

  async resolve(request: StreamRequest): Promise<StreamResult> {
    this.latestRequestId = request.requestId
    this.assertActive(request)

    const candidates = this.candidates(request)
    if (!candidates.length) {
      throw new AppError({
        code: 'SOURCE_EXHAUSTED',
        message: 'no stream provider available',
        details: { requestId: request.requestId },
      })
    }

    const failures: AppError[] = []
    for (const provider of candidates) {
      this.assertActive(request)

      const cached = await this.readCache(request, provider)
      if (cached) return cached

      try {
        return await this.resolveWithProvider(provider, request)
      } catch (error) {
        if (request.signal.aborted || this.latestRequestId !== request.requestId) {
          throw this.cancelled(request)
        }
        failures.push(toAppError(error))
      }
    }

    this.assertActive(request)
    throw new AppError({
      code: 'SOURCE_EXHAUSTED',
      message: 'all stream providers failed',
      details: {
        requestId: request.requestId,
        failures: failures.map(error => error.code),
      },
    })
  }

  private candidates(request: StreamRequest): MusicProvider[] {
    const providers = this.providers.withCapability('stream')
    const preferred = request.preferredProviderId
    if (!preferred) return providers
    const index = providers.findIndex(provider => provider.id === preferred)
    if (index <= 0) return providers
    const [provider] = providers.splice(index, 1)
    if (provider) providers.unshift(provider)
    return providers
  }

  private async readCache(request: StreamRequest, provider: MusicProvider): Promise<StreamResult | null> {
    if (!this.cache) return null
    let entry: StreamCacheEntry | null
    try {
      entry = await this.cache.get(request.track, provider.id, request.quality)
    } catch {
      return null
    }
    this.assertActive(request)
    if (!entry) return null
    if (entry.expiresAt > 0 && entry.expiresAt <= this.now()) return null
    if (!isValidStreamUrl(entry.url, this.maxUrlLength)) return null
    return {
      url: entry.url,
      providerId: entry.providerId || provider.id,
      quality: entry.quality || request.quality,
      expiresAt: entry.expiresAt,
      fromCache: true,
    }
  }

  private async resolveWithProvider(provider: MusicProvider, request: StreamRequest): Promise<StreamResult> {
    const result = await this.runWithTimeout(this.providerTimeoutMs, request.signal, signal =>
      provider.resolveStream(request.track, request.quality, signal),
    )
    this.assertActive(request)

    if (!result || !isValidStreamUrl(result.url, this.maxUrlLength)) {
      throw new AppError({
        code: 'UNSUPPORTED',
        message: `provider ${provider.id} returned invalid stream url`,
        details: { providerId: provider.id },
      })
    }

    if (this.probe) {
      const reachable = await this.runWithTimeout(this.validationTimeoutMs, request.signal, signal =>
        this.probe ? this.probe(result.url, signal).catch(() => false) : Promise.resolve(true),
      )
      this.assertActive(request)
      if (!reachable) {
        throw new AppError({
          code: 'NETWORK',
          message: `stream url unreachable: ${provider.id}`,
          retryable: true,
          details: { providerId: provider.id },
        })
      }
    }

    const stream: StreamResult = {
      url: result.url,
      providerId: provider.id,
      quality: result.quality || request.quality,
      expiresAt: Number.isFinite(result.expiresAt) ? result.expiresAt : 0,
      fromCache: false,
    }
    await this.writeCache(request, provider, stream)
    return stream
  }

  private async writeCache(request: StreamRequest, provider: MusicProvider, stream: StreamResult): Promise<void> {
    if (!this.cache) return
    try {
      await this.cache.set(request.track, provider.id, request.quality, {
        url: stream.url,
        providerId: stream.providerId,
        quality: stream.quality,
        expiresAt: stream.expiresAt,
      })
    } catch {
      // 缓存失败不影响本次播放
    }
  }

  private runWithTimeout<T>(
    timeoutMs: number,
    outer: AbortSignal,
    task: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController()
    return new Promise<T>((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        handle.cancel()
        outer.removeEventListener('abort', onAbort)
      }
      const finish = (): boolean => {
        if (settled) return false
        settled = true
        cleanup()
        return true
      }
      const handle = this.timer.setTimeout(() => {
        if (!finish()) return
        controller.abort()
        reject(new AppError({
          code: 'TIMEOUT',
          message: `stream operation timed out after ${timeoutMs}ms`,
          details: { timeoutMs },
        }))
      }, timeoutMs)
      const onAbort = (): void => {
        if (!finish()) return
        controller.abort()
        reject(new AppError({
          code: 'CANCELLED',
          message: 'stream request cancelled',
          retryable: false,
        }))
      }

      if (outer.aborted) {
        onAbort()
        return
      }
      outer.addEventListener('abort', onAbort)

      try {
        task(controller.signal).then(
          value => {
            if (!finish()) return
            resolve(value)
          },
          error => {
            if (!finish()) return
            reject(error)
          },
        )
      } catch (error) {
        if (!finish()) return
        reject(error)
      }
    })
  }

  private assertActive(request: StreamRequest): void {
    if (request.signal.aborted || this.latestRequestId !== request.requestId) {
      throw this.cancelled(request)
    }
  }

  private cancelled(request: StreamRequest): AppError {
    return new AppError({
      code: 'CANCELLED',
      message: 'stream request cancelled',
      retryable: false,
      details: { requestId: request.requestId },
    })
  }
}
