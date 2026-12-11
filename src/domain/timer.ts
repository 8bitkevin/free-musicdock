/**
 * Domain 计时器端口。
 *
 * 业务代码不直接依赖 `setTimeout`，测试可注入手动计时器。
 */

export interface TimerHandle {
  cancel(): void
}

export interface Timer {
  setTimeout(callback: () => void, delayMs: number): TimerHandle
}

export const systemTimer: Timer = {
  setTimeout(callback, delayMs) {
    const handle = setTimeout(callback, delayMs)
    return { cancel: () => clearTimeout(handle) }
  },
}
