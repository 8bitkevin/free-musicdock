// 编解码的具体实现：只依赖 node:zlib / node:crypto，便于独立单测。
// IPC 注册与入参校验分别在 index.ts 与 @shared/codec 中完成。

import {
  constants as cryptoConstants,
  createCipheriv,
  createDecipheriv,
  createHash,
  publicEncrypt,
  randomBytes,
} from 'node:crypto'
import { constants as zlibConstants, deflate, inflate } from 'node:zlib'
import type {
  FmdCryptoResult,
  FmdZlibResult,
  NormalizedCryptoRequest,
  NormalizedInflateRequest,
} from '@shared/codec'

const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

export const runCrypto = (request: NormalizedCryptoRequest): FmdCryptoResult => {
  try {
    switch (request.op) {
      case 'hash':
        return { ok: true, value: createHash(request.algorithm).update(request.data).digest('hex') }

      case 'aes-encrypt':
      case 'aes-decrypt': {
        const cipher = request.op === 'aes-encrypt'
          ? createCipheriv(request.algorithm, request.key, request.iv)
          : createDecipheriv(request.algorithm, request.key, request.iv)
        const result = Buffer.concat([cipher.update(request.data), cipher.final()])
        return { ok: true, value: new Uint8Array(result) }
      }

      case 'random-bytes':
        return { ok: true, value: new Uint8Array(randomBytes(request.size)) }

      case 'rsa-no-padding-encrypt': {
        const result = publicEncrypt(
          { key: request.key, padding: cryptoConstants.RSA_NO_PADDING },
          request.data,
        )
        return { ok: true, value: new Uint8Array(result) }
      }

      default:
        return { ok: false, error: 'Unsupported crypto operation' }
    }
  } catch (err) {
    return { ok: false, error: toErrorMessage(err) }
  }
}

export const inflateBuffer = async(request: NormalizedInflateRequest): Promise<FmdZlibResult> => {
  const finishFlush = request.finishFlush === 'sync'
    ? zlibConstants.Z_SYNC_FLUSH
    : zlibConstants.Z_FINISH

  return await new Promise(resolve => {
    inflate(request.data, { finishFlush }, (err, result) => {
      if (err) {
        resolve({ ok: false, error: err.message })
        return
      }
      resolve({ ok: true, value: new Uint8Array(result) })
    })
  })
}

export const deflateBuffer = async(request: NormalizedInflateRequest): Promise<FmdZlibResult> => {
  return await new Promise(resolve => {
    deflate(request.data, (err, result) => {
      if (err) {
        resolve({ ok: false, error: err.message })
        return
      }
      resolve({ ok: true, value: new Uint8Array(result) })
    })
  })
}
