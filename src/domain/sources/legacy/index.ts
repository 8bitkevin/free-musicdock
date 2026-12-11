/**
 * LegacyProvider：把现有按平台复制的 musicSdk 模块包装为统一 Provider。
 *
 * Domain 不 import renderer 代码；真实 sdk 由渲染层在接线时注入。
 * 统一超时、取消与错误码，旧搜索/取流/歌词/封面能力保持可用。
 */

import { AppError, type AppErrorCode } from '../../error'
import { systemTimer, type Timer, type TimerHandle } from '../../timer'
import type {
  Capability,
  LyricPayload,
  MusicProvider,
  Quality,
  SearchQuery,
  StreamResult,
  TrackCandidate,
  TrackRef,
} from '../provider'

export const DEFAULT_LEGACY_TIMEOUT_MS = 3000

export interface LegacyMusicInfo {
  id: string
  source: string
  name: string
  singer: string
  interval?: string | null
  meta: {
    albumName?: string
    picUrl?: string | null
    [key: string]: unknown
  }
}

export interface LegacySearchResult {
  list: LegacyMusicInfo[]
  total?: number
  page?: number
  allPage?: number
  limit?: number
  source?: string
}

export interface LegacySearch {
  search(keyword: string, page?: number, limit?: number): Promise<LegacySearchResult>
}

export interface LegacyLyricInfo {
  lyric: string
  tlyric?: string | null
  rlyric?: string | null
  fmdlyric?: string | null
}

export interface LegacyUrlPayload {
  url: string
  type?: Quality
}

export interface LegacyRequest<T> {
  promise: Promise<T>
}

export interface LegacySdkModule {
  musicSearch?: LegacySearch
  getMusicUrl?(
    musicInfo: LegacyMusicInfo,
    quality: Quality,
  ): LegacyRequest<LegacyUrlPayload> | Promise<LegacyUrlPayload | string> | LegacyUrlPayload | string
  getLyric?(
    musicInfo: LegacyMusicInfo,
    isGetLyricx?: boolean,
  ): LegacyRequest<LegacyLyricInfo> | Promise<LegacyLyricInfo>
  getPic?(
    musicInfo: LegacyMusicInfo,
  ): LegacyRequest<string | null> | Promise<string | null>
}

export interface LegacyProviderOptions {
  id: string
  name: string
  sdk: LegacySdkModule
  capabilities?: readonly Capability[]
  timeoutMs?: number
  timer?: Timer
}

export interface LegacyProviderDefinition {
  id: string
  name: string
  sdk: LegacySdkModule
}

export type LegacyFactoryOptions = Omit<LegacyProviderOptions, 'id' | 'name' | 'sdk'>

/** 把 `mm:ss` / `hh:mm:ss` 转为毫秒；非法值返回 undefined。 */
export const parseLegacyInterval = (interval: string | null | undefined): number | undefined => {
  if (typeof interval !== 'string' || !interval.trim()) return undefined
  const parts = interval.split(':').map(part => Number.parseInt(part, 10))
  if (!parts.length || parts.some(part => Number.isNaN(part))) return undefined
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + part
  return seconds > 0 ? seconds * 1000 : undefined
}

const isLegacyRequest = (value: unknown): value is LegacyRequest<unknown> => {
  return typeof value === 'object' && value !== null && 'promise' in value
}

const unwrap = async <T>(value: T | LegacyRequest<T> | Promise<T>): Promise<T> => {
  if (isLegacyRequest(value)) return await (value as LegacyRequest<T>).promise
  return await value
}

export class LegacyProvider implements MusicProvider {
  readonly id: string
  readonly name: string
  readonly capabilities: ReadonlySet<Capability>
  private readonly sdk: LegacySdkModule
  private readonly timeoutMs: number
  private readonly timer: Timer

  constructor(options: LegacyProviderOptions) {
    this.id = options.id
    this.name = options.name
    this.sdk = options.sdk
    this.timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_LEGACY_TIMEOUT_MS)
    this.timer = options.timer ?? systemTimer
    this.capabilities = new Set(options.capabilities ?? this.detectCapabilities())
  }

  async search(query: SearchQuery, signal: AbortSignal): Promise<TrackCandidate[]> {
    const sdkSearch = this.requireSdk('search', () => this.sdk.musicSearch)
    const result = await this.run('search', signal, () =>
      sdkSearch.search.call(sdkSearch, query.keyword, query.page ?? 1, query.limit),
    )
    const list = Array.isArray(result?.list) ? result.list : []
    return list.map(item => this.toCandidate(item))
  }

  async resolveStream(track: TrackRef, quality: Quality, signal: AbortSignal): Promise<StreamResult> {
    this.assertCapability('stream')
    const getMusicUrl = this.sdk.getMusicUrl
    if (!getMusicUrl) throw this.unsupported('stream')
    const info = this.toLegacyInfo(track)

    const payload = await this.run('stream', signal, () =>
      unwrap(getMusicUrl.call(this.sdk, info, quality)),
    )
    const url = typeof payload === 'string' ? payload : payload?.url
    if (!url) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: `${this.id} stream url is empty`,
        details: { providerId: this.id },
      })
    }
    return {
      url,
      providerId: this.id,
      quality: typeof payload === 'string' ? quality : payload.type ?? quality,
      expiresAt: 0,
    }
  }

  async getLyric(track: TrackRef, signal: AbortSignal): Promise<LyricPayload> {
    this.assertCapability('lyric')
    const getLyric = this.sdk.getLyric
    if (!getLyric) throw this.unsupported('lyric')
    const info = this.toLegacyInfo(track)

    const payload = await this.run('lyric', signal, () =>
      unwrap(getLyric.call(this.sdk, info, true)),
    )
    return {
      lyric: typeof payload?.lyric === 'string' ? payload.lyric : '',
      tlyric: payload?.tlyric ?? null,
      rlyric: payload?.rlyric ?? null,
      fmdlyric: payload?.fmdlyric ?? null,
    }
  }

  async getPicture(track: TrackRef, signal: AbortSignal): Promise<string> {
    this.assertCapability('picture')
    const getPic = this.sdk.getPic
    if (!getPic) throw this.unsupported('picture')
    const info = this.toLegacyInfo(track)

    const url = await this.run('picture', signal, () => unwrap(getPic.call(this.sdk, info)))
    if (typeof url !== 'string' || !url) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: `${this.id} picture url is empty`,
        details: { providerId: this.id },
      })
    }
    return url
  }

  private detectCapabilities(): Capability[] {
    const capabilities: Capability[] = []
    if (this.sdk.musicSearch) capabilities.push('search')
    if (this.sdk.getMusicUrl) capabilities.push('stream')
    if (this.sdk.getLyric) capabilities.push('lyric')
    if (this.sdk.getPic) capabilities.push('picture')
    return capabilities
  }

  private requireSdk<T>(capability: Capability, getter: () => T | undefined): T {
    this.assertCapability(capability)
    const sdk = getter()
    if (!sdk) throw this.unsupported(capability)
    return sdk
  }

  private assertCapability(capability: Capability): void {
    if (this.capabilities.has(capability)) return
    throw this.unsupported(capability)
  }

  private unsupported(capability: Capability): AppError {
    return new AppError({
      code: 'UNSUPPORTED',
      message: `provider ${this.id} does not support ${capability}`,
      details: { providerId: this.id, capability },
    })
  }

  private toCandidate(item: LegacyMusicInfo): TrackCandidate {
    const durationMs = parseLegacyInterval(item.interval)
    const album = typeof item.meta?.albumName === 'string' ? item.meta.albumName : undefined
    const pictureUrl = typeof item.meta?.picUrl === 'string' ? item.meta.picUrl : undefined
    return {
      id: String(item.id),
      source: item.source || this.id,
      name: item.name,
      singer: item.singer,
      album,
      durationMs,
      interval: item.interval ?? undefined,
      pictureUrl,
      meta: { legacy: item },
    }
  }

  private toLegacyInfo(track: TrackRef): LegacyMusicInfo {
    const candidate = track as Partial<TrackCandidate> & {
      meta?: { legacy?: LegacyMusicInfo }
    }
    const legacy = candidate.meta?.legacy
    if (legacy && typeof legacy === 'object') return legacy
    return {
      id: track.id,
      source: track.source,
      name: candidate.name ?? '',
      singer: candidate.singer ?? '',
      interval: candidate.interval ?? null,
      meta: {
        albumName: candidate.album,
        picUrl: candidate.pictureUrl,
      },
    }
  }

  private run<T>(operation: string, signal: AbortSignal, task: () => T | Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal.aborted) {
        reject(this.cancelled(operation))
        return
      }

      let settled = false
      let handle: TimerHandle | null = null
      let onAbort: () => void = () => {}

      const finish = (action: () => void): void => {
        if (settled) return
        settled = true
        handle?.cancel()
        signal.removeEventListener('abort', onAbort)
        action()
      }

      onAbort = () => {
        finish(() => reject(this.cancelled(operation)))
      }
      signal.addEventListener('abort', onAbort)
      handle = this.timer.setTimeout(() => {
        finish(() => reject(new AppError({
          code: 'TIMEOUT',
          message: `${this.id} ${operation} timed out after ${this.timeoutMs}ms`,
          details: { providerId: this.id, operation, timeoutMs: this.timeoutMs },
        })))
      }, this.timeoutMs)

      Promise.resolve()
        .then(task)
        .then(
          value => finish(() => resolve(value)),
          error => finish(() => reject(this.classify(error, operation))),
        )
    })
  }

  private cancelled(operation: string): AppError {
    return new AppError({
      code: 'CANCELLED',
      message: `${this.id} ${operation} cancelled`,
      retryable: false,
      details: { providerId: this.id, operation },
    })
  }

  private classify(error: unknown, operation: string): AppError {
    if (error instanceof AppError) return error
    const message = error instanceof Error ? error.message : String(error)
    let code: AppErrorCode = 'NETWORK'
    if (/not found|get lyric failed|不存在/i.test(message)) code = 'NOT_FOUND'
    return new AppError({
      code,
      message: `${this.id} ${operation} failed: ${message}`,
      cause: error,
      details: { providerId: this.id, operation },
    })
  }
}

export const createLegacyProviders = (
  definitions: readonly LegacyProviderDefinition[],
  options: LegacyFactoryOptions = {},
): LegacyProvider[] => {
  return definitions.map(definition => new LegacyProvider({ ...options, ...definition }))
}
