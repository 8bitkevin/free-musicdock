// 本地取流服务由 Main 持有动态端口和实例令牌，渲染层只能通过窄 IPC 调用。

import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, ipcMain } from 'electron'
import log from 'electron-log/node'
import { isTrustedIpcSender, isUserApiWebContents } from '@main/ipc/sender'
import type { FmdHttpResult } from '@shared/http'
import {
  LOCAL_API_ABORT_CHANNEL,
  LOCAL_API_REQUEST_CHANNEL,
  normalizeLocalApiRequest,
  type NormalizedLocalApiRequest,
} from '@shared/localApi'

const HEALTH_TIMEOUT = 1500
const START_TIMEOUT = 10_000
const REQUEST_TIMEOUT = 90_000
const configuredPort = Number(process.env.FMD_API_PORT)
const token = process.env.FMD_API_TOKEN || randomBytes(32).toString('base64url')
const instance = process.env.FMD_API_INSTANCE || randomUUID()
let port = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535 ? configuredPort : 0
let child: ChildProcess | null = null
let isStopping = false
let startPromise: Promise<void> | null = null
const activeRequests = new Map<string, AbortController>()
const abortedRequests = new Set<string>()

const resolveEntry = (): string | null => {
  const candidates = [
    path.join(process.resourcesPath, 'local-music-api', 'server.mjs'),
    path.join(app.getAppPath(), 'tools/local-music-api', 'server.mjs'),
    path.join(__dirname, '../tools/local-music-api/server.mjs'),
    path.join(process.cwd(), 'tools/local-music-api/server.mjs'),
  ]
  return candidates.find(candidate => fs.existsSync(candidate)) ?? null
}

const baseUrl = (): string => `http://127.0.0.1:${port}`

const isHealthy = async(): Promise<boolean> => {
  if (!port) return false
  try {
    const response = await fetch(`${baseUrl()}/health`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT),
    })
    if (!response.ok) return false
    const data = await response.json() as { ok?: boolean, instance?: string }
    return data.ok === true && data.instance === instance
  } catch {
    return false
  }
}

const pipeLog = (stream: NodeJS.ReadableStream | null, level: 'info' | 'warn'): void => {
  stream?.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim()
    if (text) log[level](`[local-api] ${text}`)
  })
}

const waitForReady = (proc: ChildProcess): Promise<void> => new Promise((resolve, reject) => {
  let settled = false
  let buffered = ''
  const timer = setTimeout(() => finish(new Error('本地取流服务启动超时')), START_TIMEOUT)
  const finish = (error?: Error): void => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    if (error) reject(error)
    else resolve()
  }

  proc.stdout?.on('data', (chunk: Buffer) => {
    buffered += chunk.toString()
    const lines = buffered.split(/\r?\n/)
    buffered = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const message = JSON.parse(line) as { type?: string, port?: number, instance?: string }
        if (message.type === 'fmd-local-api-ready' && message.instance === instance
          && Number.isInteger(message.port) && Number(message.port) > 0) {
          port = Number(message.port)
          void isHealthy().then(healthy => {
            finish(healthy ? undefined : new Error('本地取流服务实例握手失败'))
          }, error => finish(error instanceof Error ? error : new Error(String(error))))
          continue
        }
      } catch {
        // 普通日志按原样输出；服务不会输出歌曲、查询或令牌。
      }
      log.info(`[local-api] ${line}`)
    }
  })
  proc.once('error', error => finish(error))
  proc.once('exit', (code, signal) => {
    finish(new Error(`本地取流服务提前退出 code=${code ?? 'null'} signal=${signal ?? 'null'}`))
  })
})

const start = async(): Promise<void> => {
  if (await isHealthy()) {
    log.info('[local-api] 复用通过实例授权校验的运行实例')
    return
  }

  const entry = resolveEntry()
  if (!entry) throw new Error('未找到本地取流服务入口')

  const proc = spawn(process.execPath, [entry], {
    cwd: path.dirname(entry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      FMD_API_PORT: String(port),
      FMD_API_TOKEN: token,
      FMD_API_INSTANCE: instance,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child = proc
  pipeLog(proc.stderr, 'warn')
  proc.on('error', error => {
    log.error(`[local-api] 启动失败：${error.message}`)
    if (child === proc) child = null
  })
  proc.on('exit', (code, signal) => {
    if (child === proc) child = null
    if (isStopping) {
      log.info('[local-api] 已随应用退出')
      return
    }
    log.warn(`[local-api] 进程退出 code=${code ?? 'null'} signal=${signal ?? 'null'}`)
  })
  await waitForReady(proc)
  log.info(`[local-api] 服务已就绪，端口 ${port}`)
}

const toFailure = (error: unknown, fallbackCode: string): FmdHttpResult => {
  const err = error instanceof Error ? error : new Error(String(error))
  return {
    ok: false,
    error: {
      message: err.name === 'AbortError' ? '请求已取消' : err.message,
      code: err.name === 'AbortError' ? 'CANCELLED' : (error as NodeJS.ErrnoException).code ?? fallbackCode,
    },
  }
}

const handleRequest = async(payload: unknown): Promise<FmdHttpResult> => {
  let request: NormalizedLocalApiRequest
  try {
    request = normalizeLocalApiRequest(payload)
  } catch (error) {
    return toFailure(error, 'INVALID_INPUT')
  }

  const controller = new AbortController()
  activeRequests.set(request.requestId, controller)
  if (abortedRequests.delete(request.requestId)) controller.abort()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
  try {
    await startPromise
    if (controller.signal.aborted || !port) throw new DOMException('Request aborted', 'AbortError')
    const query = request.op === 'url'
      ? `?${new URLSearchParams({
        name: request.name,
        singer: request.singer ?? '',
        quality: request.quality ?? '320k',
        source: request.source ?? '',
      }).toString()}`
      : ''
    const response = await fetch(`${baseUrl()}${request.op === 'health' ? '/health' : '/url'}${query}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
    const headers: Record<string, string> = {}
    response.headers.forEach((value, key) => { headers[key] = value })
    return {
      ok: true,
      response: {
        statusCode: response.status,
        statusMessage: response.statusText,
        headers,
        body: await response.text(),
      },
    }
  } catch (error) {
    return toFailure(error, 'LOCAL_API_UNAVAILABLE')
  } finally {
    clearTimeout(timer)
    activeRequests.delete(request.requestId)
    abortedRequests.delete(request.requestId)
  }
}

const stop = (): void => {
  isStopping = true
  for (const controller of activeRequests.values()) controller.abort()
  activeRequests.clear()
  if (!child) return
  child.kill()
  child = null
}

let isRegistered = false
export default (): void => {
  if (isRegistered) return
  isRegistered = true
  startPromise = start().catch(error => {
    log.error(`[local-api] ${error instanceof Error ? error.message : String(error)}`)
    throw error
  })
  startPromise.catch(() => {})

  ipcMain.handle(LOCAL_API_REQUEST_CHANNEL, (event, payload: unknown) => {
    if (!isTrustedIpcSender(event) || isUserApiWebContents(event.sender.id)) {
      return { ok: false, error: { message: 'Untrusted IPC sender', code: 'UNTRUSTED_SENDER' } }
    }
    return handleRequest(payload)
  })
  ipcMain.on(LOCAL_API_ABORT_CHANNEL, (event, requestId: unknown) => {
    if (!isTrustedIpcSender(event) || isUserApiWebContents(event.sender.id)) return
    if (typeof requestId !== 'string') return
    abortedRequests.add(requestId)
    activeRequests.get(requestId)?.abort()
    activeRequests.delete(requestId)
  })
  app.on('will-quit', stop)
}
