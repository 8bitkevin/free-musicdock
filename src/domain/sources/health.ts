/**
 * 音源健康度与熔断。
 *
 * 纯 TypeScript：记录成功率、P95 延迟、连续失败与错误码分布；
 * 连续失败达到阈值后熔断 5 分钟，期间该源不参与 fan-out。
 */

import type { AppError, AppErrorCode } from '../error'

export const DEFAULT_FAILURE_THRESHOLD = 3
export const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000
export const DEFAULT_LATENCY_WINDOW = 50

export type ProviderHealthStatus = 'healthy' | 'degraded' | 'down'

export interface ProviderHealthSnapshot {
  providerId: string
  successCount: number
  failureCount: number
  /** 0..1。 */
  successRate: number
  p95LatencyMs: number
  consecutiveFailures: number
  circuitOpen: boolean
  circuitOpenUntil: number
  lastErrorCode: AppErrorCode | null
  errorCounts: Partial<Record<AppErrorCode, number>>
  status: ProviderHealthStatus
}

export interface SourceHealthOptions {
  failureThreshold?: number
  cooldownMs?: number
  latencyWindow?: number
  now?: () => number
}

interface ProviderHealthState {
  successCount: number
  failureCount: number
  latencies: number[]
  consecutiveFailures: number
  circuitOpenUntil: number
  lastErrorCode: AppErrorCode | null
  errorCounts: Map<AppErrorCode, number>
}

const p95 = (values: readonly number[]): number => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1))
  return Math.round(sorted[index] ?? 0)
}

export class SourceHealthMonitor {
  private readonly failureThreshold: number
  private readonly cooldownMs: number
  private readonly latencyWindow: number
  private readonly now: () => number
  private readonly states = new Map<string, ProviderHealthState>()
  private readonly listeners = new Set<(snapshot: ProviderHealthSnapshot) => void>()

  constructor(options: SourceHealthOptions = {}) {
    this.failureThreshold = Math.max(1, Math.floor(options.failureThreshold ?? DEFAULT_FAILURE_THRESHOLD))
    this.cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_COOLDOWN_MS)
    this.latencyWindow = Math.max(1, Math.floor(options.latencyWindow ?? DEFAULT_LATENCY_WINDOW))
    this.now = options.now ?? Date.now
  }

  recordSuccess(providerId: string, latencyMs: number, now = this.now()): ProviderHealthSnapshot {
    const state = this.ensure(providerId)
    state.successCount += 1
    state.consecutiveFailures = 0
    state.circuitOpenUntil = 0
    this.pushLatency(state, latencyMs)
    return this.emit(providerId, state, now)
  }

  recordFailure(
    providerId: string,
    error: AppError | AppErrorCode,
    latencyMs = 0,
    now = this.now(),
  ): ProviderHealthSnapshot {
    const state = this.ensure(providerId)
    const code = typeof error === 'string' ? error : error.code
    state.failureCount += 1
    state.consecutiveFailures += 1
    state.lastErrorCode = code
    state.errorCounts.set(code, (state.errorCounts.get(code) ?? 0) + 1)
    this.pushLatency(state, latencyMs)
    if (state.consecutiveFailures >= this.failureThreshold) {
      state.circuitOpenUntil = now + this.cooldownMs
    }
    return this.emit(providerId, state, now)
  }

  isAvailable(providerId: string, now = this.now()): boolean {
    const state = this.states.get(providerId)
    return !state || state.circuitOpenUntil <= now
  }

  snapshot(providerId: string, now = this.now()): ProviderHealthSnapshot | null {
    const state = this.states.get(providerId)
    return state ? this.toSnapshot(providerId, state, now) : null
  }

  snapshots(now = this.now()): ProviderHealthSnapshot[] {
    return [...this.states.entries()]
      .map(([providerId, state]) => this.toSnapshot(providerId, state, now))
      .sort((a, b) => a.providerId.localeCompare(b.providerId))
  }

  subscribe(listener: (snapshot: ProviderHealthSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  reset(providerId?: string): void {
    if (providerId === undefined) {
      this.states.clear()
      return
    }
    this.states.delete(providerId)
  }

  private ensure(providerId: string): ProviderHealthState {
    let state = this.states.get(providerId)
    if (!state) {
      state = {
        successCount: 0,
        failureCount: 0,
        latencies: [],
        consecutiveFailures: 0,
        circuitOpenUntil: 0,
        lastErrorCode: null,
        errorCounts: new Map(),
      }
      this.states.set(providerId, state)
    }
    return state
  }

  private pushLatency(state: ProviderHealthState, latencyMs: number): void {
    if (!Number.isFinite(latencyMs) || latencyMs < 0) return
    state.latencies.push(Math.round(latencyMs))
    if (state.latencies.length > this.latencyWindow) {
      state.latencies.splice(0, state.latencies.length - this.latencyWindow)
    }
  }

  private toSnapshot(providerId: string, state: ProviderHealthState, now: number): ProviderHealthSnapshot {
    const total = state.successCount + state.failureCount
    const successRate = total ? state.successCount / total : 0
    const circuitOpen = state.circuitOpenUntil > now
    let status: ProviderHealthStatus = 'healthy'
    if (circuitOpen) status = 'down'
    else if (state.consecutiveFailures > 0) status = 'degraded'

    return {
      providerId,
      successCount: state.successCount,
      failureCount: state.failureCount,
      successRate,
      p95LatencyMs: p95(state.latencies),
      consecutiveFailures: state.consecutiveFailures,
      circuitOpen,
      circuitOpenUntil: state.circuitOpenUntil,
      lastErrorCode: state.lastErrorCode,
      errorCounts: Object.fromEntries(state.errorCounts) as Partial<Record<AppErrorCode, number>>,
      status,
    }
  }

  private emit(providerId: string, state: ProviderHealthState, now: number): ProviderHealthSnapshot {
    const snapshot = this.toSnapshot(providerId, state, now)
    for (const listener of this.listeners) listener(snapshot)
    return snapshot
  }
}
