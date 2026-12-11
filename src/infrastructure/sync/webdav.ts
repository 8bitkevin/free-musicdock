// 极简 WebDAV 传输：只依赖注入的 HTTP 适配器，便于在 Main 进程复用现有 HTTP 能力或单测模拟。

export interface WebDavResponse {
  status: number
  body: string
}

export interface WebDavRequest {
  url: string
  method: 'GET' | 'PUT' | 'MKCOL' | 'PROPFIND'
  headers?: Record<string, string>
  body?: string
}

export interface WebDavHttp {
  request: (request: WebDavRequest) => Promise<WebDavResponse>
}

const normalizeSegments = (path: string): string[] => {
  const segments = path.split('/').filter(Boolean)
  if (segments.some(segment => segment === '.' || segment === '..')) {
    throw new Error(`Invalid WebDAV path: ${path}`)
  }
  return segments
}

const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8" ?>'
  + '<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>'

const decodeHref = (href: string): string => {
  return href
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

const extractHrefs = (xml: string): string[] => {
  const hrefs: string[] = []
  const pattern = /<[^>]*href[^>]*>([^<]+)<\/[^>]*href[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(xml)) != null) {
    const href = match[1]?.trim()
    if (href) hrefs.push(decodeHref(href))
  }
  return hrefs
}

export class WebDavStore {
  constructor(
    private readonly baseUrl: string,
    private readonly http: WebDavHttp,
    /** 例如 `Basic base64(user:pass)`；不传则不发送 Authorization。 */
    private readonly authHeader?: string,
  ) {}

  private buildUrl(segments: string[]): string {
    const base = this.baseUrl.replace(/\/+$/, '')
    return `${base}/${segments.map(encodeURIComponent).join('/')}`
  }

  private headers(): Record<string, string> {
    return this.authHeader ? { Authorization: this.authHeader } : {}
  }

  async get(path: string): Promise<string | null> {
    const segments = normalizeSegments(path)
    const response = await this.http.request({
      url: this.buildUrl(segments),
      method: 'GET',
      headers: this.headers(),
    })
    if (response.status === 404) return null
    if (response.status >= 200 && response.status < 300) return response.body
    throw new Error(`WebDAV GET ${path} failed: ${response.status}`)
  }

  private toPathname(value: string): string | null {
    try {
      return new URL(value, this.baseUrl).pathname
    } catch {
      return null
    }
  }

  /** 列出目录下的直接子项名称（不含目录自身），用于对端设备发现。 */
  async list(path: string): Promise<string[]> {
    const segments = normalizeSegments(path)
    const url = this.buildUrl(segments)
    const response = await this.http.request({
      url,
      method: 'PROPFIND',
      headers: {
        ...this.headers(),
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: PROPFIND_BODY,
    })
    if (response.status === 404) return []
    const ok = response.status === 207 || (response.status >= 200 && response.status < 300)
    if (!ok) throw new Error(`WebDAV PROPFIND ${path} failed: ${response.status}`)

    const directory = this.toPathname(`${url}/`)
    if (!directory) return []
    const names = new Set<string>()
    for (const href of extractHrefs(response.body)) {
      const pathname = this.toPathname(href)
      if (!pathname || !pathname.startsWith(directory)) continue
      const rest = pathname.slice(directory.length)
      if (!rest || rest.includes('/')) continue
      try {
        names.add(decodeURIComponent(rest))
      } catch {
        names.add(rest)
      }
    }
    return [...names].sort()
  }

  async put(path: string, body: string): Promise<void> {
    const segments = normalizeSegments(path)
    const response = await this.http.request({
      url: this.buildUrl(segments),
      method: 'PUT',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body,
    })
    if (response.status >= 200 && response.status < 300) return
    if (response.status !== 409) throw new Error(`WebDAV PUT ${path} failed: ${response.status}`)

    // 409 通常表示父目录不存在，逐级 MKCOL 后重试一次。
    await this.ensureParents(segments)
    const retry = await this.http.request({
      url: this.buildUrl(segments),
      method: 'PUT',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body,
    })
    if (retry.status >= 200 && retry.status < 300) return
    throw new Error(`WebDAV PUT ${path} failed: ${retry.status}`)
  }

  private async ensureParents(fileSegments: string[]): Promise<void> {
    const directories = fileSegments.slice(0, -1)
    for (let index = 1; index <= directories.length; index++) {
      const segments = directories.slice(0, index)
      const response = await this.http.request({
        url: this.buildUrl(segments),
        method: 'MKCOL',
        headers: this.headers(),
      })
      const ok = (response.status >= 200 && response.status < 300) || response.status === 405
      if (!ok) throw new Error(`WebDAV MKCOL ${segments.join('/')} failed: ${response.status}`)
    }
  }
}
