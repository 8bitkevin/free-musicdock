/**
 * 统一领域错误。
 *
 * 错误分类见 `docs/architecture.md`：业务逻辑只依赖 `code` 与 `retryable`，不比较文案。
 */

export type AppErrorCode =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'NOT_FOUND'
  | 'UNSUPPORTED'
  | 'DECODER'
  | 'SOURCE_EXHAUSTED'
  | 'PERMISSION'
  | 'INVALID_INPUT'
  | 'INTERNAL'

const DEFAULT_RETRYABLE: ReadonlySet<AppErrorCode> = new Set(['NETWORK', 'TIMEOUT'])

export interface AppErrorOptions {
  code: AppErrorCode
  message?: string
  cause?: unknown
  retryable?: boolean
  details?: Record<string, unknown>
}

export class AppError extends Error {
  readonly code: AppErrorCode
  readonly retryable: boolean
  readonly details: Record<string, unknown> | undefined

  constructor(options: AppErrorOptions) {
    super(options.message ?? options.code, { cause: options.cause })
    this.name = 'AppError'
    this.code = options.code
    this.retryable = options.retryable ?? DEFAULT_RETRYABLE.has(options.code)
    this.details = options.details
  }
}

export const isAppError = (value: unknown): value is AppError => value instanceof AppError

export const toAppError = (value: unknown, fallback: AppErrorCode = 'INTERNAL'): AppError => {
  if (isAppError(value)) return value
  if (value instanceof Error) {
    return new AppError({ code: fallback, message: value.message, cause: value })
  }
  return new AppError({ code: fallback, message: String(value) })
}
