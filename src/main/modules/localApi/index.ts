// 本地取流服务：主进程启动时拉起 tools/local-music-api/server.mjs，
// 用 Electron 自带的 Node 运行时执行，打包后无需用户额外安装 Node。
// 启动前先探测 3527 端口，已手动运行的实例直接复用，避免端口冲突。

import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import log from 'electron-log/node'

const PORT = Number(process.env.FMD_API_PORT) || 3527
const HEALTH_URL = `http://127.0.0.1:${PORT}/health`
const HEALTH_TIMEOUT = 1500

let child: ChildProcess | null = null
let isStopping = false

const resolveEntry = () => {
  // 打包态由 electron-builder 复制到 resources/local-music-api；
  // 开发态脚本在仓库 tools/ 下。不依赖 app.isPackaged：
  // 直接用 Electron 跑 `electron .` 时该标志同样为 true。
  const candidates = [
    path.join(process.resourcesPath, 'local-music-api', 'server.mjs'),
    path.join(app.getAppPath(), 'tools/local-music-api', 'server.mjs'),
    path.join(__dirname, '../tools/local-music-api/server.mjs'),
    path.join(process.cwd(), 'tools/local-music-api', 'server.mjs'),
  ]
  return candidates.find(candidate => fs.existsSync(candidate)) ?? null
}

const isHealthy = async() => {
  try {
    const response = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(HEALTH_TIMEOUT) })
    if (!response.ok) return false
    const data = await response.json() as { ok?: boolean }
    return data.ok === true
  } catch {
    return false
  }
}

const pipeLog = (stream: NodeJS.ReadableStream | null, level: 'info' | 'warn') => {
  stream?.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim()
    if (text) log[level](`[local-api] ${text}`)
  })
}

const stop = () => {
  if (!child) return
  isStopping = true
  child.kill()
  child = null
}

const start = async() => {
  if (await isHealthy()) {
    log.info(`[local-api] 复用已运行的实例 ${HEALTH_URL}`)
    return
  }

  const entry = resolveEntry()
  if (!entry) {
    log.warn('[local-api] 未找到 server.mjs，本地取流服务不会自动启动')
    return
  }

  const proc = spawn(process.execPath, [entry], {
    cwd: path.dirname(entry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      FMD_API_PORT: String(PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child = proc
  pipeLog(proc.stdout, 'info')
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
}

let isRegistered = false
export default () => {
  if (isRegistered) return
  isRegistered = true
  void start()
  app.on('will-quit', stop)
}
