import http from 'node:http'
import type { Socket } from 'node:net'
import { getAddress } from '@common/utils/nodejs'
import { sendTaskbarButtonClick } from '@main/modules/winMain'
import {
  FixedWindowRateLimiter,
  extractBearerToken,
  generateToken,
  getRequiredScope,
  isAllowedCorsOrigin,
  normalizeOpenApiPath,
  resolveTokenScopes,
  type OpenApiScope,
  type OpenApiTokens,
} from './auth'

const sendJson = (res: http.ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

const sendText = (res: http.ServerResponse, code: number, body: string) => {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(body)
}

let status: FMD.OpenAPI.Status = {
  status: false,
  message: '',
  address: '',
  token: '',
  readToken: '',
}

type SubscribeKeys = keyof FMD.Player.Status

let httpServer: http.Server | null = null
const sockets = new Set<Socket>()
const responses = new Map<http.ServerResponse<http.IncomingMessage>, SubscribeKeys[]>()
let playerStatusKeys: SubscribeKeys[] = []

const controlToken = { value: '' }
const readToken = { value: '' }

const getTokens = (): OpenApiTokens => ({ control: controlToken.value, read: readToken.value })

const persistTokens = () => {
  const patch: Partial<FMD.AppSetting> = {}
  if (global.fmd.appSetting['openAPI.token'] !== controlToken.value) patch['openAPI.token'] = controlToken.value
  if (global.fmd.appSetting['openAPI.readToken'] !== readToken.value) patch['openAPI.readToken'] = readToken.value
  if (Object.keys(patch).length) global.fmd.event_app.update_config(patch)
}

const rateLimiter = new FixedWindowRateLimiter(120, 60_000)
const requestIds = new Map<string, number>()
const requestIdTtlMs = 5 * 60_000

const defaultFilter = [
  'status',
  'name',
  'singer',
  'albumName',
  'lyricLineText',
  'duration',
  'progress',
  'playbackRate',
] satisfies SubscribeKeys[]

const parseFilter = (filter: string | null) => {
  if (filter == null) return defaultFilter
  const filterKeys = filter.split(',')
  const subKeys = playerStatusKeys.filter(k => filterKeys.includes(k))
  return subKeys.length ? subKeys : defaultFilter
}

const handleSendStatus = (res: http.ServerResponse<http.IncomingMessage>, params: URLSearchParams) => {
  const keys = parseFilter(params.get('filter'))
  const resp: Partial<Record<SubscribeKeys, unknown>> = {}
  for (const k of keys) resp[k] = global.fmd.player_status[k]
  sendJson(res, 200, resp)
}

const handleSendAllLyric = (res: http.ServerResponse<http.IncomingMessage>) => {
  sendJson(res, 200, {
    lyric: global.fmd.player_status.lyric,
    tlyric: global.fmd.player_status.tlyric,
    rlyric: global.fmd.player_status.rlyric,
    fmdlyric: global.fmd.player_status.fmdlyric,
  })
}

const handleSubscribePlayerStatus = (req: http.IncomingMessage, res: http.ServerResponse<http.IncomingMessage>, params: URLSearchParams) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    Connection: 'keep-alive',
    'Cache-Control': 'no-cache',
  })
  req.socket.setTimeout(0)
  req.on('close', () => {
    res.end('OK')
    responses.delete(res)
  })
  const keys = parseFilter(params.get('filter'))
  responses.set(res, keys)
  for (const [k, v] of Object.entries(global.fmd.player_status)) {
    if (!keys.includes(k as SubscribeKeys)) continue
    res.write(`event: ${k}\n`)
    res.write(`data: ${JSON.stringify(v)}\n\n`)
  }
}

const readJsonBody = async(req: http.IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > 64 * 1024) throw new Error('Payload too large')
    chunks.push(buf)
  }
  if (!chunks.length) return {}
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
  return parsed as Record<string, unknown>
}

const pruneRequestIds = (now: number) => {
  for (const [key, expiresAt] of requestIds) {
    if (expiresAt <= now) requestIds.delete(key)
  }
}

const hasSeenRequest = (requestId: string | null): boolean => {
  if (!requestId) return false
  pruneRequestIds(Date.now())
  const expiresAt = requestIds.get(requestId)
  return expiresAt != null && expiresAt > Date.now()
}

const rememberRequest = (requestId: string | null) => {
  if (!requestId) return
  requestIds.set(requestId, Date.now() + requestIdTtlMs)
}

const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim() !== '') return Number(value)
  return Number.NaN
}

const toBoolean = (value: unknown): boolean | null => {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return null
}

const handleControl = (pathname: string, body: Record<string, unknown>, params: URLSearchParams): { code: number, message: string } => {
  switch (pathname) {
    case '/play':
      sendTaskbarButtonClick('play')
      return { code: 200, message: 'OK' }
    case '/pause':
      sendTaskbarButtonClick('pause')
      return { code: 200, message: 'OK' }
    case '/skip-next':
      sendTaskbarButtonClick('next')
      return { code: 200, message: 'OK' }
    case '/skip-prev':
      sendTaskbarButtonClick('prev')
      return { code: 200, message: 'OK' }
    case '/collect':
      sendTaskbarButtonClick('collect')
      return { code: 200, message: 'OK' }
    case '/uncollect':
      sendTaskbarButtonClick('unCollect')
      return { code: 200, message: 'OK' }
    case '/seek': {
      const offset = toNumber(body.offset ?? params.get('offset'))
      if (Number.isNaN(offset) || offset < 0 || offset > global.fmd.player_status.duration) {
        return { code: 400, message: 'Invalid offset' }
      }
      sendTaskbarButtonClick('seek', Number(offset.toFixed(3)))
      return { code: 200, message: 'OK' }
    }
    case '/volume': {
      const volume = toNumber(body.volume ?? params.get('volume'))
      if (Number.isNaN(volume) || volume < 0 || volume > 100) {
        return { code: 400, message: 'Invalid volume' }
      }
      sendTaskbarButtonClick('volume', volume / 100)
      return { code: 200, message: 'OK' }
    }
    case '/mute': {
      const mute = toBoolean(body.mute ?? params.get('mute'))
      if (mute == null) return { code: 400, message: 'Invalid mute value' }
      sendTaskbarButtonClick('mute', mute)
      return { code: 200, message: 'OK' }
    }
    default:
      return { code: 404, message: 'Not found' }
  }
}

const setCorsHeaders = (req: http.IncomingMessage, res: http.ServerResponse): boolean => {
  const origin = req.headers.origin
  if (!origin) return true
  if (!isAllowedCorsOrigin(origin)) return false
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  return true
}

const handleRequest = async(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
  if (!setCorsHeaders(req, res)) {
    sendJson(res, 403, { error: 'Origin not allowed' })
    return
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const limit = rateLimiter.check(req.socket.remoteAddress ?? 'unknown')
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds))
    sendJson(res, 429, { error: 'Too many requests' })
    return
  }

  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const pathname = normalizeOpenApiPath(url.pathname)
  const scope = getRequiredScope(pathname)
  if (!scope) {
    sendJson(res, 404, { error: 'Not found' })
    return
  }

  const token = extractBearerToken(req.headers.authorization) ??
    url.searchParams.get('token') ??
    url.searchParams.get('access_token')
  const granted = resolveTokenScopes(token, getTokens())
  if (!granted) {
    sendJson(res, 401, { error: 'Unauthorized' })
    return
  }
  if (!granted.has(scope as OpenApiScope)) {
    sendJson(res, 403, { error: 'Forbidden' })
    return
  }

  if (scope === 'control') {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }
    let body: Record<string, unknown>
    try {
      body = await readJsonBody(req)
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid body' })
      return
    }
    const requestId = typeof body.requestId === 'string' ? body.requestId : url.searchParams.get('requestId')
    if (hasSeenRequest(requestId)) {
      sendJson(res, 200, { ok: true, duplicate: true })
      return
    }
    const result = handleControl(pathname, body, url.searchParams)
    if (result.code === 200) {
      rememberRequest(requestId)
      sendJson(res, 200, { ok: true })
    } else {
      sendJson(res, result.code, { error: result.message })
    }
    return
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    sendJson(res, 405, { error: 'Method not allowed' })
    return
  }

  switch (pathname) {
    case '/status':
      handleSendStatus(res, url.searchParams)
      return
    case '/lyric':
      sendText(res, 200, global.fmd.player_status.lyric)
      return
    case '/lyric-all':
      handleSendAllLyric(res)
      return
    case '/subscribe-player-status':
      handleSubscribePlayerStatus(req, res, url.searchParams)
      return
    default:
      sendJson(res, 404, { error: 'Not found' })
  }
}

const handleStartServer = async(port: number, ip: string) => new Promise<void>((resolve, reject) => {
  playerStatusKeys = Object.keys(global.fmd.player_status) as SubscribeKeys[]
  const server = http.createServer((req, res) => {
    void handleRequest(req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal error' })
      else res.end()
    })
  })
  httpServer = server
  server.on('error', error => {
    httpServer = null
    reject(error)
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => {
      sockets.delete(socket)
    })
    socket.setTimeout(4000)
  })
  server.on('listening', () => {
    const addr = server.address()
    if (!addr) {
      httpServer = null
      reject(new Error('address is null'))
      return
    }
    resolve()
  })
  server.listen(port, ip)
})

const handleStopServer = async(): Promise<void> => {
  const server = httpServer
  httpServer = null
  if (!server) return
  await new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
    server.closeAllConnections?.()
    for (const socket of sockets) socket.destroy()
    sockets.clear()
    responses.clear()
  })
}

const sendStatus = (status: Partial<FMD.Player.Status>) => {
  if (!responses.size) return
  for (const [resp, keys] of responses) {
    for (const [k, v] of Object.entries(status)) {
      if (!keys.includes(k as SubscribeKeys)) continue
      resp.write(`event: ${k}\n`)
      resp.write(`data: ${JSON.stringify(v)}\n\n`)
    }
  }
}

const resetStatus = () => {
  status.status = false
  status.message = ''
  status.address = ''
}

export const stopServer = async() => {
  global.fmd.event_app.off('player_status', sendStatus)
  rateLimiter.reset()
  requestIds.clear()
  if (!httpServer) {
    resetStatus()
    return status
  }
  await handleStopServer().then(() => {
    resetStatus()
  }).catch((err: unknown) => {
    status.message = err instanceof Error ? err.message : String(err)
  })
  return status
}

export const startServer = async(port: number, bindLan: boolean, tokens?: Partial<OpenApiTokens>) => {
  if (status.status) await stopServer()
  if (tokens?.control) controlToken.value = tokens.control
  if (tokens?.read) readToken.value = tokens.read
  if (!controlToken.value) controlToken.value = generateToken()
  if (!readToken.value) readToken.value = generateToken()
  persistTokens()

  await handleStartServer(port, bindLan ? '0.0.0.0' : '127.0.0.1').then(() => {
    status.status = true
    status.message = ''
    let address = ['127.0.0.1']
    if (bindLan) address = [...address, ...getAddress()]
    status.address = address.join(', ')
  }).catch((err: unknown) => {
    resetStatus()
    status.message = err instanceof Error ? err.message : String(err)
    httpServer = null
  })

  if (status.status) {
    global.fmd.event_app.off('player_status', sendStatus)
    global.fmd.event_app.on('player_status', sendStatus)
  }
  status.token = controlToken.value
  status.readToken = readToken.value
  return status
}

export const regenerateTokens = (): FMD.OpenAPI.Status => {
  controlToken.value = generateToken()
  readToken.value = generateToken()
  status.token = controlToken.value
  status.readToken = readToken.value
  persistTokens()
  return status
}

export const revokeTokens = (): FMD.OpenAPI.Status => {
  controlToken.value = ''
  readToken.value = ''
  status.token = ''
  status.readToken = ''
  persistTokens()
  return status
}

export const getStatus = (): FMD.OpenAPI.Status => status
