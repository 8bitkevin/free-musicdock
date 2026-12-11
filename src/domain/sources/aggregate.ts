/**
 * 多音源并发搜索聚合。
 *
 * Fan-out 只请求启用且具备 search 能力的 Provider；单源 3 s 超时，总预算 5 s；
 * 部分成功即返回，失败源返回结构化错误供健康度模块消费。
 */

import { AppError, toAppError } from '../error'
import { systemTimer, type Timer, type TimerHandle } from '../timer'
import { normalizeCandidate } from './normalize'
import type { MusicProvider, SearchQuery, TrackCandidate } from './provider'
import type { SourceRegistry } from './registry'

export const DEFAULT_PER_PROVIDER_TIMEOUT_MS = 3000
export const DEFAULT_TOTAL_BUDGET_MS = 5000
export const DEFAULT_CONCURRENCY = 6

export interface ProviderFailure {
  providerId: string
  error: AppError
}

export interface SourceHealthReporter {
  isAvailable(providerId: string): boolean
  recordSuccess(providerId: string, latencyMs: number): void
  recordFailure(providerId: string, error: AppError, latencyMs: number): void
}

export interface AggregateSearchResult {
  tracks: TrackCandidate[]
  failures: ProviderFailure[]
  /** 总预算耗尽时仍未完成的 Provider。 */
  timedOut: string[]
  providerCount: number
}

export interface SourceAggregatorOptions {
  registry: SourceRegistry
  timer?: Timer
  perProviderTimeoutMs?: number
  totalBudgetMs?: number
  concurrency?: number
  health?: SourceHealthReporter
  now?: () => number
}

type ProviderStatus = 'pending' | 'done' | 'failed'

interface AggregateState {
  readonly results: Array<TrackCandidate[] | undefined>
  readonly failures: ProviderFailure[]
  readonly status: ProviderStatus[]
}

export class SourceAggregator {
  private readonly registry: SourceRegistry
  private readonly timer: Timer
  private readonly perProviderTimeoutMs: number
  private readonly totalBudgetMs: number
  private readonly concurrency: number
  private readonly health: SourceHealthReporter | undefined
  private readonly now: () => number

  constructor(options: SourceAggregatorOptions) {
    this.registry = options.registry
    this.timer = options.timer ?? systemTimer
    this.perProviderTimeoutMs = Math.max(1, options.perProviderTimeoutMs ?? DEFAULT_PER_PROVIDER_TIMEOUT_MS)
    this.totalBudgetMs = Math.max(1, options.totalBudgetMs ?? DEFAULT_TOTAL_BUDGET_MS)
    this.concurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY))
    this.health = options.health
    this.now = options.now ?? Date.now
  }

  async search(query: SearchQuery, signal: AbortSignal): Promise<AggregateSearchResult> {
    if (signal.aborted) throw this.cancelled()
    const providers = this.registry.withCapability('search')
      .filter(provider => this.health?.isAvailable(provider.id) !== false)
    if (!providers.length) {
      return { tracks: [], failures: [], timedOut: [], providerCount: 0 }
    }

    const state: AggregateState = {
      results: new Array<TrackCandidate[] | undefined>(providers.length),
      failures: [],
      status: providers.map(() => 'pending'),
    }

    const budgetController = new AbortController()
    let budgetExpired = false
    const budgetTimer: { handle: TimerHandle | null } = { handle: null }
    let onAbort: () => void = () => {}

    const budget = new Promise<'budget'>(resolve => {
      budgetTimer.handle = this.timer.setTimeout(() => {
        budgetExpired = true
        budgetController.abort()
        resolve('budget')
      }, this.totalBudgetMs)
    })
    const aborted = new Promise<'aborted'>(resolve => {
      if (signal.aborted) {
        resolve('aborted')
        return
      }
      onAbort = () => resolve('aborted')
      signal.addEventListener('abort', onAbort, { once: true })
    })

    const tasks = providers.map((provider, index) => async(): Promise<void> => {
      const startedAt = this.now()
      try {
        const tracks = await this.searchProvider(provider, query, signal, budgetController.signal)
        if (budgetExpired || signal.aborted) return
        this.health?.recordSuccess(provider.id, Math.max(0, this.now() - startedAt))
        state.results[index] = tracks.map(track => normalizeCandidate(track))
        state.status[index] = 'done'
      } catch (error) {
        if (budgetExpired || signal.aborted) return
        const appError = toAppError(error)
        this.health?.recordFailure(provider.id, appError, Math.max(0, this.now() - startedAt))
        state.status[index] = 'failed'
        state.failures.push({ providerId: provider.id, error: appError })
      }
    })

    const all = this.runPool(tasks, this.concurrency)
    const winner = await Promise.race([all.then(() => 'done' as const), budget, aborted])
    budgetTimer.handle?.cancel()
    signal.removeEventListener('abort', onAbort)

    if (winner === 'aborted' || signal.aborted) throw this.cancelled()

    const tracks: TrackCandidate[] = []
    for (const result of state.results) {
      if (result) tracks.push(...result)
    }

    const timedOut = budgetExpired
      ? providers.filter((_, index) => state.status[index] === 'pending').map(provider => provider.id)
      : []

    return {
      tracks,
      failures: state.failures,
      timedOut,
      providerCount: providers.length,
    }
  }

  private async searchProvider(
    provider: MusicProvider,
    query: SearchQuery,
    outer: AbortSignal,
    budget: AbortSignal,
  ): Promise<TrackCandidate[]> {
    const controller = new AbortController()
    const abort = (): void => controller.abort()
    if (outer.aborted || budget.aborted) controller.abort()
    outer.addEventListener('abort', abort)
    budget.addEventListener('abort', abort)

    try {
      return await this.withTimeout(provider.search(query, controller.signal), controller)
    } finally {
      outer.removeEventListener('abort', abort)
      budget.removeEventListener('abort', abort)
    }
  }

  private withTimeout<T>(promise: Promise<T>, controller: AbortController): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (controller.signal.aborted) {
        reject(this.cancelled())
        return
      }

      let settled = false
      let handle: TimerHandle | null = null
      let onAbort: () => void = () => {}

      const finish = (action: () => void): void => {
        if (settled) return
        settled = true
        handle?.cancel()
        controller.signal.removeEventListener('abort', onAbort)
        action()
      }

      onAbort = () => {
        finish(() => reject(this.cancelled()))
      }
      controller.signal.addEventListener('abort', onAbort, { once: true })
      handle = this.timer.setTimeout(() => {
        finish(() => {
          controller.abort()
          reject(new AppError({
            code: 'TIMEOUT',
            message: `provider search timed out after ${this.perProviderTimeoutMs}ms`,
            details: { timeoutMs: this.perProviderTimeoutMs },
          }))
        })
      }, this.perProviderTimeoutMs)

      promise.then(
        value => finish(() => resolve(value)),
        error => finish(() => reject(error)),
      )
    })
  }

  private async runPool(tasks: Array<() => Promise<void>>, limit: number): Promise<void> {
    let next = 0
    const workerCount = Math.min(Math.max(1, limit), tasks.length)
    const workers = Array.from({ length: workerCount }, async(): Promise<void> => {
      while (next < tasks.length) {
        const index = next
        next += 1
        await tasks[index]?.()
      }
    })
    await Promise.all(workers)
  }

  private cancelled(): AppError {
    return new AppError({
      code: 'CANCELLED',
      message: 'aggregate search cancelled',
      retryable: false,
    })
  }
}
