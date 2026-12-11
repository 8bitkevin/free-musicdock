import { requestMsg } from '../message'

/**
 * 旧 SDK 只返回带 cancelHttp 的请求对象，不认识 AbortSignal。
 * 这里在发出请求后绑定取消信号，让聚合搜索超时或切歌时真正中止底层请求。
 */
export const bindAbort = (requestObj, signal) => {
  if (!signal) return requestObj.promise
  if (signal.aborted) {
    requestObj.cancelHttp?.()
    return Promise.reject(new Error(requestMsg.cancelRequest))
  }
  const onAbort = () => { requestObj.cancelHttp?.() }
  signal.addEventListener('abort', onAbort, { once: true })
  return requestObj.promise.finally(() => {
    signal.removeEventListener('abort', onAbort)
  })
}

export const isAbortError = (error, signal) => {
  return signal?.aborted === true || (error instanceof Error && error.message == requestMsg.cancelRequest)
}
