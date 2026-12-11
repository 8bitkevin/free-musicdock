// Main 进程的 WebDAV HTTP 适配器：复用 needle，输出 WebDavStore 需要的简单响应。
// 不经过渲染层 HTTP 契约，避免把 MKCOL 等 WebDAV 方法暴露给窄 IPC。

import needle from 'needle'
import type { WebDavHttp, WebDavRequest } from '@root/infrastructure/sync/webdav'

const toBody = (body: unknown): string => {
  if (typeof body === 'string') return body
  if (Buffer.isBuffer(body)) return body.toString('utf8')
  if (body == null) return ''
  return String(body)
}

export const createWebDavHttp = (timeout = 15_000): WebDavHttp => ({
  request: (request: WebDavRequest) => new Promise((resolve, reject) => {
    try {
      // needle 类型未声明 MKCOL；运行时会按字符串发送方法。
      const method = request.method.toLowerCase() as needle.NeedleHttpVerbs
      needle.request(
        method,
        request.url,
        request.body ?? null,
        {
          headers: request.headers,
          timeout,
          json: false,
          parse_response: false,
        },
        (err, response) => {
          if (err) {
            reject(err instanceof Error ? err : new Error(String(err)))
            return
          }
          resolve({
            status: response.statusCode ?? 0,
            body: toBody(response.body),
          })
        },
      )
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)))
    }
  }),
})
