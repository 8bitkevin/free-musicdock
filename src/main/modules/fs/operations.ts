// 文件操作的具体实现：只依赖 node:fs，便于独立单测。
// 入参校验在 @shared/fs，IPC 注册在 index.ts。

import { constants } from 'node:fs'
import { access, copyFile, mkdir, readFile, rename, unlink } from 'node:fs/promises'
import type { FmdFsRequest, FmdFsResult } from '@shared/fs'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

export const runFsRequest = async(request: FmdFsRequest): Promise<FmdFsResult> => {
  try {
    switch (request.op) {
      case 'exists':
        try {
          await access(request.path, constants.F_OK)
          return { ok: true, value: true }
        } catch {
          return { ok: true, value: false }
        }

      case 'read-text':
        return { ok: true, value: await readFile(request.path, 'utf8') }

      case 'mkdir':
        await mkdir(request.path, { recursive: true })
        return { ok: true, value: null }

      case 'remove':
        try {
          await unlink(request.path)
        } catch (err) {
          // 与原 removeFile 行为一致：文件不存在视为成功
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
        }
        return { ok: true, value: null }

      case 'copy':
        await copyFile(request.source, request.target)
        return { ok: true, value: null }

      case 'move':
        await rename(request.source, request.target)
        return { ok: true, value: null }

      default:
        return { ok: false, error: 'Unsupported fs operation' }
    }
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }
}
