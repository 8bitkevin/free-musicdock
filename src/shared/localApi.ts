// 本地取流服务的窄 IPC 契约。令牌与动态端口只保留在 Main，不向渲染层暴露。

import type { FmdHttpResult } from '@shared/http'

export const LOCAL_API_REQUEST_CHANNEL = 'fmd:local-api:request'
export const LOCAL_API_ABORT_CHANNEL = 'fmd:local-api:abort'

export type LocalApiRequestOptions =
  | { op: 'health' }
  | { op: 'url', name: string, singer?: string, quality?: string, source?: string }

export type NormalizedLocalApiRequest = LocalApiRequestOptions & { requestId: string }

export interface FmdLocalApiRequestHandle {
  requestId: string
  promise: Promise<FmdHttpResult>
  abort: () => void
}

export interface FmdLocalApi {
  localApi: {
    request: (options: LocalApiRequestOptions) => FmdLocalApiRequestHandle
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const readString = (value: unknown, maxLength: number): string => {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

export const normalizeLocalApiRequest = (input: unknown): NormalizedLocalApiRequest => {
  if (!isRecord(input)) throw new Error('Invalid local API payload')
  const requestId = readString(input.requestId, 128)
  if (!requestId) throw new Error('Invalid local API requestId')

  if (input.op === 'health') return { op: 'health', requestId }
  if (input.op !== 'url') throw new Error('Unsupported local API operation')

  const name = readString(input.name, 300)
  if (!name) throw new Error('Invalid local API song name')
  const quality = readString(input.quality, 32) || '320k'
  if (!['128k', '320k', 'flac', 'flac24bit'].includes(quality)) throw new Error('Invalid local API quality')
  const source = readString(input.source, 32)
  if (source && !['kw', 'wy', 'tx', 'kg', 'mg'].includes(source)) throw new Error('Invalid local API source')

  return {
    op: 'url',
    requestId,
    name,
    singer: readString(input.singer, 300),
    quality,
    source,
  }
}
