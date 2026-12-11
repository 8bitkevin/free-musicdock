// 主窗口网络能力的共享契约：类型、IPC channel 与入参校验。
// 该模块保持纯函数，不依赖 Electron / Node / DOM。

export const HTTP_REQUEST_CHANNEL = 'fmd:http:request'
export const HTTP_ABORT_CHANNEL = 'fmd:http:abort'

export type HttpMethod = 'get' | 'head' | 'post' | 'put' | 'delete' | 'patch'
export type HttpResponseFormat = 'json' | 'text' | 'script'

export interface FmdHttpRequestOptions {
  url: string
  method?: HttpMethod | string
  headers?: Record<string, string | string[] | number>
  body?: unknown
  format?: HttpResponseFormat
  /** 响应体编码：base64 用于需要保留二进制内容的场景。 */
  responseEncoding?: 'utf8' | 'base64'
  timeout?: number
}

export interface FmdHttpResponse {
  statusCode: number
  statusMessage: string
  headers: Record<string, string | string[] | undefined>
  body: string
}

export interface FmdHttpFailure {
  message: string
  code?: string
}

export type FmdHttpResult =
  | { ok: true, response: FmdHttpResponse }
  | { ok: false, error: FmdHttpFailure }

export interface FmdHttpRequestHandle {
  requestId: string
  promise: Promise<FmdHttpResult>
  abort: () => void
}

export interface FmdHttpApi {
  http: {
    request: (options: FmdHttpRequestOptions) => FmdHttpRequestHandle
  }
}

export interface NormalizedHttpRequest {
  requestId: string
  url: string
  method: HttpMethod
  headers: Record<string, string | string[]>
  body: unknown
  format: HttpResponseFormat
  responseEncoding: 'utf8' | 'base64'
  timeout: number
}

const httpMethods = new Set<string>(['get', 'head', 'post', 'put', 'delete', 'patch'])
const defaultTimeout = 15_000
const maxTimeout = 60_000

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const normalizeHeaders = (value: unknown): Record<string, string | string[]> => {
  if (!isRecord(value)) return {}
  const headers: Record<string, string | string[]> = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') headers[key] = item
    else if (typeof item === 'number') headers[key] = String(item)
    else if (Array.isArray(item) && item.every(v => typeof v === 'string')) headers[key] = item as string[]
  }
  return headers
}

export const normalizeHttpRequest = (input: unknown): NormalizedHttpRequest => {
  if (!isRecord(input)) throw new Error('Invalid HTTP payload')

  const requestId = typeof input.requestId === 'string' ? input.requestId : ''
  if (!requestId || requestId.length > 128) throw new Error('Invalid HTTP requestId')

  const url = typeof input.url === 'string' ? input.url.trim() : ''
  if (!url) throw new Error('Invalid HTTP url')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`Invalid HTTP url: ${url}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported HTTP protocol: ${parsed.protocol}`)
  }

  const method = (typeof input.method === 'string' ? input.method : 'get').toLowerCase()
  if (!httpMethods.has(method)) throw new Error(`Unsupported HTTP method: ${method}`)

  const format: HttpResponseFormat = input.format === 'text' || input.format === 'script'
    ? input.format
    : 'json'

  const responseEncoding = input.responseEncoding === 'base64' ? 'base64' : 'utf8'

  const timeout = typeof input.timeout === 'number' && Number.isFinite(input.timeout)
    ? Math.min(Math.max(Math.round(input.timeout), 1), maxTimeout)
    : defaultTimeout

  return {
    requestId,
    url,
    method: method as HttpMethod,
    headers: normalizeHeaders(input.headers),
    body: input.body ?? null,
    format,
    responseEncoding,
    timeout,
  }
}
