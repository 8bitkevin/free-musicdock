// 渲染层文件能力的共享契约：channel、类型与入参校验。
// 该模块保持纯函数，不依赖 Electron / Node / DOM。

export const FS_REQUEST_CHANNEL = 'fmd:fs:request'

export interface FmdFsApi {
  fs: {
    exists: (path: string) => Promise<boolean>
    readTextFile: (path: string) => Promise<string>
    mkdir: (path: string) => Promise<void>
    remove: (path: string) => Promise<void>
    copyFile: (source: string, target: string) => Promise<void>
    moveFile: (source: string, target: string) => Promise<void>
  }
}

export type FmdFsRequest =
  | { op: 'exists', path: string }
  | { op: 'read-text', path: string }
  | { op: 'mkdir', path: string }
  | { op: 'remove', path: string }
  | { op: 'copy', source: string, target: string }
  | { op: 'move', source: string, target: string }

export type FmdFsResult =
  | { ok: true, value: boolean }
  | { ok: true, value: string }
  | { ok: true, value: null }
  | { ok: false, error: string }

const maxPathLength = 4096

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const toPath = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value || value.length > maxPathLength || value.includes('\0')) {
    throw new Error(`Invalid ${field}`)
  }
  return value
}

export const normalizeFsRequest = (input: unknown): FmdFsRequest => {
  if (!isRecord(input)) throw new Error('Invalid fs payload')

  switch (input.op) {
    case 'exists':
    case 'read-text':
    case 'mkdir':
    case 'remove':
      return { op: input.op, path: toPath(input.path, 'fs path') }

    case 'copy':
    case 'move':
      return {
        op: input.op,
        source: toPath(input.source, 'fs source'),
        target: toPath(input.target, 'fs target'),
      }

    default:
      throw new Error(`Unsupported fs op: ${String(input.op)}`)
  }
}
