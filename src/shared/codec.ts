// 渲染层编解码能力的共享契约：zlib 与 crypto 的 channel、类型与入参校验。
// 该模块保持纯函数，不依赖 Electron / Node / DOM。

export const ZLIB_INFLATE_CHANNEL = 'fmd:zlib:inflate'
export const ZLIB_DEFLATE_CHANNEL = 'fmd:zlib:deflate'
export const CRYPTO_SYNC_CHANNEL = 'fmd:crypto:sync'

/** 字符串按 UTF-8 处理；字节视图跨进程后统一为 Uint8Array。 */
export type CodecBytes = Uint8Array | string

export type FinishFlush = 'finish' | 'sync'
export type HashAlgorithm = 'md5' | 'sha1'
export type AesAlgorithm = 'aes-128-cbc' | 'aes-128-ecb'

export interface FmdZlibApi {
  inflate: (options: { data: CodecBytes, finishFlush?: FinishFlush }) => Promise<Uint8Array>
}

export interface FmdCryptoApi {
  hashSync: (algorithm: HashAlgorithm, data: CodecBytes) => string
  aesEncryptSync: (options: { algorithm: AesAlgorithm, key: CodecBytes, iv?: CodecBytes, data: CodecBytes }) => Uint8Array
  aesDecryptSync: (options: { algorithm: AesAlgorithm, key: CodecBytes, iv?: CodecBytes, data: CodecBytes }) => Uint8Array
  randomBytesSync: (size: number) => Uint8Array
  rsaNoPaddingEncryptSync: (options: { key: string, data: CodecBytes }) => Uint8Array
}

export interface FmdCodecApi {
  zlib: FmdZlibApi
  crypto: FmdCryptoApi
}

export type FmdZlibResult =
  | { ok: true, value: Uint8Array }
  | { ok: false, error: string }

export type FmdCryptoResult =
  | { ok: true, value: string | Uint8Array }
  | { ok: false, error: string }

export interface NormalizedInflateRequest {
  data: Uint8Array
  finishFlush: FinishFlush
}

export type FmdCryptoRequest =
  | { op: 'hash', algorithm: HashAlgorithm, data: CodecBytes }
  | { op: 'aes-encrypt' | 'aes-decrypt', algorithm: AesAlgorithm, key: CodecBytes, iv?: CodecBytes, data: CodecBytes }
  | { op: 'random-bytes', size: number }
  | { op: 'rsa-no-padding-encrypt', key: string, data: CodecBytes }

export type NormalizedCryptoRequest =
  | { op: 'hash', algorithm: HashAlgorithm, data: Uint8Array }
  | { op: 'aes-encrypt' | 'aes-decrypt', algorithm: AesAlgorithm, key: Uint8Array, iv: Uint8Array | null, data: Uint8Array }
  | { op: 'random-bytes', size: number }
  | { op: 'rsa-no-padding-encrypt', key: string, data: Uint8Array }

const maxDataBytes = 8 * 1024 * 1024
const maxInflateBytes = 32 * 1024 * 1024
const maxRsaKeyBytes = 16 * 1024
const maxRandomSize = 1024

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const toBytes = (value: unknown, field: string, maxBytes: number): Uint8Array => {
  let bytes: Uint8Array
  if (typeof value === 'string') bytes = new TextEncoder().encode(value)
  else if (value instanceof Uint8Array) bytes = value
  else throw new Error(`Invalid ${field}`)

  if (bytes.byteLength > maxBytes) throw new Error(`${field} too large`)
  return bytes
}

const normalizeHashAlgorithm = (value: unknown): HashAlgorithm => {
  if (value !== 'md5' && value !== 'sha1') throw new Error(`Unsupported hash algorithm: ${String(value)}`)
  return value
}

const normalizeAesAlgorithm = (value: unknown): AesAlgorithm => {
  if (value !== 'aes-128-cbc' && value !== 'aes-128-ecb') throw new Error(`Unsupported aes algorithm: ${String(value)}`)
  return value
}

// ECB 模式不接受 iv；调用方常以空字符串表示“无 iv”，这里统一归一化为 null。
const normalizeIv = (algorithm: AesAlgorithm, value: unknown): Uint8Array | null => {
  if (algorithm === 'aes-128-ecb') return null
  if (value === undefined || value === null || value === '') return null
  const iv = toBytes(value, 'aes iv', 16)
  if (iv.byteLength !== 16) throw new Error('AES iv must be 16 bytes')
  return iv
}

export const normalizeInflateRequest = (input: unknown): NormalizedInflateRequest => {
  if (!isRecord(input)) throw new Error('Invalid inflate payload')

  const finishFlush = input.finishFlush === undefined ? 'finish' : input.finishFlush
  if (finishFlush !== 'finish' && finishFlush !== 'sync') {
    throw new Error(`Unsupported finishFlush: ${String(finishFlush)}`)
  }

  return {
    data: toBytes(input.data, 'inflate data', maxInflateBytes),
    finishFlush,
  }
}

export const normalizeCryptoRequest = (input: unknown): NormalizedCryptoRequest => {
  if (!isRecord(input)) throw new Error('Invalid crypto payload')

  switch (input.op) {
    case 'hash':
      return {
        op: 'hash',
        algorithm: normalizeHashAlgorithm(input.algorithm),
        data: toBytes(input.data, 'hash data', maxDataBytes),
      }

    case 'aes-encrypt':
    case 'aes-decrypt': {
      const algorithm = normalizeAesAlgorithm(input.algorithm)
      const key = toBytes(input.key, 'aes key', 16)
      if (key.byteLength !== 16) throw new Error('AES key must be 16 bytes')
      return {
        op: input.op,
        algorithm,
        key,
        iv: normalizeIv(algorithm, input.iv),
        data: toBytes(input.data, 'aes data', maxDataBytes),
      }
    }

    case 'random-bytes': {
      const size = input.size
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > maxRandomSize) {
        throw new Error(`Invalid random bytes size: ${String(size)}`)
      }
      return { op: 'random-bytes', size }
    }

    case 'rsa-no-padding-encrypt': {
      const key = input.key
      if (typeof key !== 'string' || !key || key.length > maxRsaKeyBytes) throw new Error('Invalid rsa public key')
      return {
        op: 'rsa-no-padding-encrypt',
        key,
        data: toBytes(input.data, 'rsa data', maxDataBytes),
      }
    }

    default:
      throw new Error(`Unsupported crypto op: ${String(input.op)}`)
  }
}
