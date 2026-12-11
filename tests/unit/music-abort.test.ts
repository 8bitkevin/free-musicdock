import { describe, expect, it, vi } from 'vitest'
import { bindAbort, isAbortError } from '@renderer/utils/musicSdk/abort'

interface FakeRequest {
  request: { promise: Promise<{ url: string }>, cancelHttp: () => void }
  resolve: (value: { url: string }) => void
  cancelHttp: ReturnType<typeof vi.fn>
}

const createRequest = (): FakeRequest => {
  let resolve: (value: { url: string }) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<{ url: string }>((res, rej) => {
    resolve = res
    reject = rej
  })
  const cancelHttp = vi.fn(() => { reject(new Error('取消http请求')) })
  return { request: { promise, cancelHttp }, resolve, cancelHttp }
}

describe('bindAbort', () => {
  it('没有信号时直接返回原 Promise', async() => {
    const { request, resolve } = createRequest()
    const promise = bindAbort(request, undefined)
    resolve({ url: 'https://example.com/a.mp3' })
    await expect(promise).resolves.toEqual({ url: 'https://example.com/a.mp3' })
  })

  it('请求前已取消时直接中止并拒绝', async() => {
    const { request, cancelHttp } = createRequest()
    request.promise.catch(() => {})
    const controller = new AbortController()
    controller.abort()
    await expect(bindAbort(request, controller.signal)).rejects.toThrow('取消http请求')
    expect(cancelHttp).toHaveBeenCalledTimes(1)
  })

  it('请求进行中取消会调用 cancelHttp 并拒绝', async() => {
    const { request, cancelHttp } = createRequest()
    const controller = new AbortController()
    const promise = bindAbort(request, controller.signal)
    controller.abort()
    expect(cancelHttp).toHaveBeenCalledTimes(1)
    await expect(promise).rejects.toThrow('取消http请求')
  })

  it('请求结束后移除 abort 监听', async() => {
    const { request, resolve, cancelHttp } = createRequest()
    const controller = new AbortController()
    const promise = bindAbort(request, controller.signal)
    resolve({ url: 'ok' })
    await expect(promise).resolves.toEqual({ url: 'ok' })
    controller.abort()
    expect(cancelHttp).not.toHaveBeenCalled()
  })

  it('isAbortError 同时识别信号与取消消息', () => {
    const controller = new AbortController()
    controller.abort()
    expect(isAbortError(new Error('other'), controller.signal)).toBe(true)
    expect(isAbortError(new Error('取消http请求'), undefined)).toBe(true)
    expect(isAbortError(new Error('other'), undefined)).toBe(false)
  })
})
