import { generateKeyPairSync } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  normalizeCryptoRequest,
  normalizeInflateRequest,
  type FmdCryptoResult,
} from '@shared/codec'
import { inflateBuffer, runCrypto } from '@main/modules/codec/operations'

const utf8 = (value: string): Uint8Array => new TextEncoder().encode(value)
const key16 = (): Uint8Array => new Uint8Array(16).fill(7)

const expectBytes = (result: FmdCryptoResult): Uint8Array => {
  if (!result.ok) throw new Error(result.error)
  if (typeof result.value === 'string') throw new Error('expected binary result')
  return result.value
}

describe('normalizeCryptoRequest', () => {
  it('归一化 hash：字符串按 UTF-8 处理', () => {
    const request = normalizeCryptoRequest({ op: 'hash', algorithm: 'md5', data: '汉' })
    expect(request.op).toBe('hash')
    if (request.op !== 'hash') throw new Error('unreachable')
    expect(request.algorithm).toBe('md5')
    expect(Array.from(request.data)).toEqual(Array.from(utf8('汉')))
  })

  it('归一化 AES：ECB 忽略 iv，CBC 校验 iv 长度', () => {
    const request = normalizeCryptoRequest({
      op: 'aes-encrypt',
      algorithm: 'aes-128-ecb',
      key: key16(),
      iv: '',
      data: 'abc',
    })
    expect(request.op).toBe('aes-encrypt')
    if (request.op !== 'aes-encrypt') throw new Error('unreachable')
    expect(request.key.byteLength).toBe(16)
    expect(request.iv).toBeNull()

    expect(() => normalizeCryptoRequest({
      op: 'aes-encrypt',
      algorithm: 'aes-128-cbc',
      key: key16(),
      iv: new Uint8Array(8),
      data: 'abc',
    })).toThrow('AES iv must be 16 bytes')
  })

  it('拒绝非法算法与密钥长度', () => {
    expect(() => normalizeCryptoRequest({ op: 'hash', algorithm: 'sha256', data: 'x' }))
      .toThrow('Unsupported hash algorithm')
    expect(() => normalizeCryptoRequest({
      op: 'aes-decrypt',
      algorithm: 'aes-256-cbc',
      key: key16(),
      data: 'x',
    })).toThrow('Unsupported aes algorithm')
    expect(() => normalizeCryptoRequest({
      op: 'aes-decrypt',
      algorithm: 'aes-128-cbc',
      key: new Uint8Array(8),
      iv: key16(),
      data: 'x',
    })).toThrow('AES key must be 16 bytes')
  })

  it('校验随机字节长度', () => {
    expect(normalizeCryptoRequest({ op: 'random-bytes', size: 16 })).toEqual({ op: 'random-bytes', size: 16 })
    expect(() => normalizeCryptoRequest({ op: 'random-bytes', size: 0 })).toThrow('Invalid random bytes size')
    expect(() => normalizeCryptoRequest({ op: 'random-bytes', size: 1.5 })).toThrow('Invalid random bytes size')
    expect(() => normalizeCryptoRequest({ op: 'random-bytes', size: 4096 })).toThrow('Invalid random bytes size')
  })

  it('校验 RSA 公钥与未知操作', () => {
    expect(() => normalizeCryptoRequest({ op: 'rsa-no-padding-encrypt', key: '', data: 'x' }))
      .toThrow('Invalid rsa public key')
    expect(() => normalizeCryptoRequest(null)).toThrow('Invalid crypto payload')
    expect(() => normalizeCryptoRequest({ op: 'zip' })).toThrow('Unsupported crypto op')
  })
})

describe('normalizeInflateRequest', () => {
  it('默认 finish，并支持 sync', () => {
    const request = normalizeInflateRequest({ data: new Uint8Array([1, 2, 3]) })
    expect(request.finishFlush).toBe('finish')
    expect(Array.from(request.data)).toEqual([1, 2, 3])
    expect(normalizeInflateRequest({ data: 'abc', finishFlush: 'sync' }).finishFlush).toBe('sync')
  })

  it('拒绝非法选项与数据', () => {
    expect(() => normalizeInflateRequest({ data: 'x', finishFlush: 'end' })).toThrow('Unsupported finishFlush')
    expect(() => normalizeInflateRequest({ data: 1 })).toThrow('Invalid inflate data')
    expect(() => normalizeInflateRequest(null)).toThrow('Invalid inflate payload')
  })
})

describe('codec operations', () => {
  it('计算 md5 与 sha1', () => {
    const md5 = runCrypto({ op: 'hash', algorithm: 'md5', data: utf8('abc') })
    expect(md5).toEqual({ ok: true, value: '900150983cd24fb0d6963f7d28e17f72' })

    const sha1 = runCrypto({ op: 'hash', algorithm: 'sha1', data: utf8('abc') })
    expect(sha1).toEqual({ ok: true, value: 'a9993e364706816aba3e25717850c26c9cd0d89d' })
  })

  it('AES-CBC 加密后可解密还原', () => {
    const data = utf8('hello world!!!!')
    const iv = new Uint8Array(16).fill(3)
    const encrypted = expectBytes(runCrypto({
      op: 'aes-encrypt',
      algorithm: 'aes-128-cbc',
      key: key16(),
      iv,
      data,
    }))
    expect(encrypted.byteLength).toBe(16)

    const decrypted = expectBytes(runCrypto({
      op: 'aes-decrypt',
      algorithm: 'aes-128-cbc',
      key: key16(),
      iv,
      data: encrypted,
    }))
    expect(Array.from(decrypted)).toEqual(Array.from(data))
  })

  it('ECB 无 iv 加解密', () => {
    const data = utf8('0123456789abcdef')
    const encrypted = expectBytes(runCrypto({
      op: 'aes-encrypt',
      algorithm: 'aes-128-ecb',
      key: key16(),
      iv: null,
      data,
    }))
    const decrypted = expectBytes(runCrypto({
      op: 'aes-decrypt',
      algorithm: 'aes-128-ecb',
      key: key16(),
      iv: null,
      data: encrypted,
    }))
    expect(Array.from(decrypted)).toEqual(Array.from(data))
  })

  it('生成指定长度的随机字节', () => {
    const bytes = expectBytes(runCrypto({ op: 'random-bytes', size: 32 }))
    expect(bytes.byteLength).toBe(32)
  })

  it('RSA_NO_PADDING 加密输出与密钥等长', () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 1024 })
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    const result = runCrypto({
      op: 'rsa-no-padding-encrypt',
      key: pem,
      data: new Uint8Array(128),
    })
    expect(expectBytes(result).byteLength).toBe(128)
  })

  it('inflate 还原压缩数据', async() => {
    const original = Buffer.from('hello 音乐世界')
    const compressed = deflateSync(original)

    const finished = await inflateBuffer({ data: new Uint8Array(compressed), finishFlush: 'finish' })
    if (!finished.ok) throw new Error(finished.error)
    expect(Buffer.from(finished.value).toString()).toBe('hello 音乐世界')

    const synced = await inflateBuffer({ data: new Uint8Array(compressed), finishFlush: 'sync' })
    if (!synced.ok) throw new Error(synced.error)
    expect(Buffer.from(synced.value).toString()).toBe('hello 音乐世界')
  })

  it('inflate 非法数据返回错误对象', async() => {
    const result = await inflateBuffer({ data: new Uint8Array([1, 2, 3]), finishFlush: 'finish' })
    expect(result.ok).toBe(false)
  })
})
