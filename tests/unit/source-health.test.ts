import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/domain/error'
import { SourceHealthMonitor } from '../../src/domain/sources/health'

describe('SourceHealthMonitor 指标', () => {
  it('未记录的源默认可用且没有快照', () => {
    const monitor = new SourceHealthMonitor()
    expect(monitor.isAvailable('kw')).toBe(true)
    expect(monitor.snapshot('kw')).toBeNull()
    expect(monitor.snapshots()).toEqual([])
  })

  it('记录成功率与 P95 延迟', () => {
    const monitor = new SourceHealthMonitor()
    for (const latency of [10, 20, 30, 40]) {
      monitor.recordSuccess('kw', latency, 1000)
    }

    const snapshot = monitor.snapshot('kw', 1000)
    expect(snapshot).toMatchObject({
      providerId: 'kw',
      successCount: 4,
      failureCount: 0,
      successRate: 1,
      consecutiveFailures: 0,
      status: 'healthy',
      circuitOpen: false,
    })
    expect(snapshot?.p95LatencyMs).toBe(40)
  })

  it('失败记录错误码、连续失败与降级状态', () => {
    const monitor = new SourceHealthMonitor()
    monitor.recordFailure('kg', new AppError({ code: 'NETWORK' }), 50, 1000)
    monitor.recordFailure('kg', 'TIMEOUT', 70, 1000)

    const snapshot = monitor.snapshot('kg', 1000)
    expect(snapshot).toMatchObject({
      successCount: 0,
      failureCount: 2,
      successRate: 0,
      consecutiveFailures: 2,
      lastErrorCode: 'TIMEOUT',
      status: 'degraded',
      circuitOpen: false,
    })
    expect(snapshot?.errorCounts).toEqual({ NETWORK: 1, TIMEOUT: 1 })
  })

  it('P95 只统计最近窗口', () => {
    const monitor = new SourceHealthMonitor({ latencyWindow: 3 })
    for (const latency of [10, 20, 30, 40]) {
      monitor.recordSuccess('kw', latency, 1000)
    }

    expect(monitor.snapshot('kw', 1000)?.p95LatencyMs).toBe(40)
  })
})

describe('SourceHealthMonitor 熔断', () => {
  it('连续失败 3 次熔断 5 分钟，冷却后恢复可用', () => {
    let now = 1000
    const monitor = new SourceHealthMonitor({ failureThreshold: 3, cooldownMs: 300_000, now: () => now })

    monitor.recordFailure('kw', 'NETWORK', 10)
    monitor.recordFailure('kw', 'NETWORK', 10)
    expect(monitor.isAvailable('kw', now)).toBe(true)

    monitor.recordFailure('kw', 'NETWORK', 10)
    expect(monitor.isAvailable('kw', now)).toBe(false)
    expect(monitor.snapshot('kw', now)).toMatchObject({
      status: 'down',
      circuitOpen: true,
      circuitOpenUntil: now + 300_000,
    })

    now += 299_999
    expect(monitor.isAvailable('kw', now)).toBe(false)
    now += 1
    expect(monitor.isAvailable('kw', now)).toBe(true)
    expect(monitor.snapshot('kw', now)?.status).toBe('degraded')
  })

  it('成功探测会关闭熔断并清零连续失败', () => {
    let now = 0
    const monitor = new SourceHealthMonitor({ failureThreshold: 1, cooldownMs: 1000, now: () => now })
    monitor.recordFailure('kw', 'NETWORK', 10)
    expect(monitor.isAvailable('kw', now)).toBe(false)

    now = 1000
    const snapshot = monitor.recordSuccess('kw', 20, now)
    expect(snapshot).toMatchObject({ status: 'healthy', consecutiveFailures: 0, circuitOpen: false })
    expect(monitor.isAvailable('kw', now)).toBe(true)
  })

  it('冷却后再次失败会重新熔断', () => {
    let now = 0
    const monitor = new SourceHealthMonitor({ failureThreshold: 1, cooldownMs: 1000, now: () => now })
    monitor.recordFailure('kw', 'NETWORK', 10)
    now = 1000
    expect(monitor.isAvailable('kw', now)).toBe(true)

    const snapshot = monitor.recordFailure('kw', 'TIMEOUT', 10, now)
    expect(snapshot.circuitOpen).toBe(true)
    expect(snapshot.circuitOpenUntil).toBe(2000)
  })
})

describe('SourceHealthMonitor 订阅与重置', () => {
  it('订阅者收到快照，取消后不再收到', () => {
    const monitor = new SourceHealthMonitor()
    const statuses: string[] = []
    const unsubscribe = monitor.subscribe(snapshot => statuses.push(snapshot.status))

    monitor.recordSuccess('kw', 10, 1000)
    monitor.recordFailure('kw', 'NETWORK', 10, 1000)
    unsubscribe()
    monitor.recordSuccess('kw', 10, 1000)

    expect(statuses).toEqual(['healthy', 'degraded'])
  })

  it('reset 支持单源与全部', () => {
    const monitor = new SourceHealthMonitor()
    monitor.recordSuccess('kw', 10, 1000)
    monitor.recordSuccess('kg', 10, 1000)

    monitor.reset('kw')
    expect(monitor.snapshot('kw')).toBeNull()
    expect(monitor.snapshots()).toHaveLength(1)

    monitor.reset()
    expect(monitor.snapshots()).toEqual([])
  })
})
