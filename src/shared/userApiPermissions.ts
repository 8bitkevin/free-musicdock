// 自定义源（UserApi）的网络权限与请求限额，保持纯函数以便单测。

export const matchNetworkPattern = (hostname: string, pattern: string): boolean => {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host) return false

  const raw = pattern.trim().toLowerCase().replace(/\.$/, '')
  if (!raw) return false
  if (raw === '*') return true

  const patternHost = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split('/')[0] ?? ''
  if (!patternHost) return false

  if (patternHost.startsWith('*.')) {
    const base = patternHost.slice(2)
    return host === base || host.endsWith(`.${base}`)
  }
  return host === patternHost
}

/**
 * undefined 表示旧脚本未声明 manifest，按兼容策略放行；
 * 声明了空数组则视为禁止联网。
 */
export const isHostAllowed = (hostname: string, patterns: string[] | undefined): boolean => {
  if (patterns == null) return true
  if (!patterns.length) return false
  return patterns.some(pattern => matchNetworkPattern(hostname, pattern))
}

export interface UserApiRequestSlot {
  allowed: boolean
  reason?: 'RATE_LIMITED' | 'CONCURRENCY_LIMITED'
  release: () => void
}

const noop = () => {}

export class UserApiRequestLimiter {
  private windowStart = 0
  private count = 0
  private active = 0

  constructor(
    private readonly maxPerWindow: number,
    private readonly windowMs: number,
    private readonly maxConcurrent: number,
  ) {}

  acquire(now = Date.now()): UserApiRequestSlot {
    if (now - this.windowStart >= this.windowMs) {
      this.windowStart = now
      this.count = 0
    }
    if (this.active >= this.maxConcurrent) {
      return { allowed: false, reason: 'CONCURRENCY_LIMITED', release: noop }
    }
    if (this.count >= this.maxPerWindow) {
      return { allowed: false, reason: 'RATE_LIMITED', release: noop }
    }

    this.count += 1
    this.active += 1
    let released = false
    return {
      allowed: true,
      release: () => {
        if (released) return
        released = true
        this.active = Math.max(0, this.active - 1)
      },
    }
  }

  reset(): void {
    this.windowStart = 0
    this.count = 0
    this.active = 0
  }
}
