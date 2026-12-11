// SQLite 设置存储：Zod 校验 + 逐 key 事务写入 + 去抖与退出 flush。

import { z } from 'zod'
import type { SqliteKysely } from './kysely'

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(jsonValueSchema),
  z.record(z.string(), jsonValueSchema),
]))

export const SettingValueSchema = jsonValueSchema
export const SettingsSnapshotSchema = z.record(z.string(), jsonValueSchema)

export const SENSITIVE_SETTING_KEYS = [
  'sync.webdav.password',
  'openAPI.token',
  'openAPI.readToken',
] as const
const SECRET_PREFIX = 'fmd-secret:v1:'

export interface SecretCodec {
  encrypt: (value: string) => string
  decrypt: (value: string) => string
}

export interface SqliteSettingsStoreOptions {
  debounceMs?: number
  now?: () => number
  secretCodec?: SecretCodec
}

export const redactSensitiveSettings = <T extends Record<string, JsonValue>>(settings: T): T => {
  const redacted = { ...settings }
  for (const key of SENSITIVE_SETTING_KEYS) {
    if (key in redacted) (redacted as Record<string, JsonValue>)[key] = ''
  }
  return redacted
}

const unavailableCodec: SecretCodec = {
  encrypt: () => { throw new Error('Secure storage is unavailable') },
  decrypt: () => { throw new Error('Secure storage is unavailable') },
}

export class SqliteSettingsStore {
  private readonly debounceMs: number
  private readonly now: () => number
  private readonly secretCodec: SecretCodec
  private pending: Record<string, JsonValue> = {}
  private timer: ReturnType<typeof setTimeout> | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly db: SqliteKysely, options: SqliteSettingsStoreOptions = {}) {
    this.debounceMs = options.debounceMs ?? 200
    this.now = options.now ?? Date.now
    this.secretCodec = options.secretCodec ?? unavailableCodec
  }

  private encodeValue(key: string, value: JsonValue): JsonValue {
    if (!SENSITIVE_SETTING_KEYS.includes(key as typeof SENSITIVE_SETTING_KEYS[number])) return value
    if (typeof value !== 'string' || !value) return ''
    return `${SECRET_PREFIX}${this.secretCodec.encrypt(value)}`
  }

  private decodeValue(key: string, value: JsonValue): { value: JsonValue, migrate: boolean } {
    if (!SENSITIVE_SETTING_KEYS.includes(key as typeof SENSITIVE_SETTING_KEYS[number])) return { value, migrate: false }
    if (typeof value !== 'string' || !value) return { value: '', migrate: false }
    if (!value.startsWith(SECRET_PREFIX)) return { value, migrate: true }
    try {
      return { value: this.secretCodec.decrypt(value.slice(SECRET_PREFIX.length)), migrate: false }
    } catch {
      return { value: '', migrate: false }
    }
  }

  private async readValue(key: string, valueJson: string): Promise<{ found: boolean, value?: JsonValue }> {
    try {
      const checked = jsonValueSchema.safeParse(JSON.parse(valueJson))
      if (!checked.success) return { found: false }
      const decoded = this.decodeValue(key, checked.data)
      if (decoded.migrate) {
        try {
          await this.setMany({ [key]: decoded.value })
        } catch {
          return { found: true, value: '' }
        }
      }
      return { found: true, value: decoded.value }
    } catch {
      return { found: false }
    }
  }

  async loadAll(): Promise<Record<string, JsonValue>> {
    const rows = await this.db.selectFrom('setting').select(['key', 'value_json']).execute()
    const result: Record<string, JsonValue> = {}
    for (const row of rows) {
      // 以 __ 开头的 key 为内部元数据（如迁移标记），不作为业务设置返回
      if (row.key.startsWith('__')) continue
      const decoded = await this.readValue(row.key, row.value_json)
      if (decoded.found && decoded.value !== undefined) result[row.key] = decoded.value
    }
    return result
  }

  async get(key: string): Promise<JsonValue | undefined> {
    const row = await this.db.selectFrom('setting')
      .select('value_json')
      .where('key', '=', key)
      .executeTakeFirst()
    if (!row) return undefined
    const decoded = await this.readValue(key, row.value_json)
    return decoded.found ? decoded.value : undefined
  }

  async setMany(patch: Record<string, JsonValue>): Promise<void> {
    const entries = Object.entries(patch)
    if (!entries.length) return
    const updatedAt = this.now()
    const encodedEntries: Array<[string, JsonValue]> = []
    let encryptionError: unknown = null
    for (const [key, value] of entries) {
      try {
        encodedEntries.push([key, this.encodeValue(key, value)])
      } catch (error) {
        encryptionError = error
      }
    }

    await this.db.transaction().execute(async(trx) => {
      for (const [key, value] of encodedEntries) {
        const valueJson = JSON.stringify(value)
        await trx.insertInto('setting')
          .values({ key, value_json: valueJson, updated_at: updatedAt, hlc: null })
          .onConflict(oc => oc.column('key').doUpdateSet({ value_json: valueJson, updated_at: updatedAt }))
          .execute()
      }
    })
    if (encryptionError) throw encryptionError
  }

  /** 去抖写入：多次调用合并为一次事务。 */
  set(patch: Record<string, JsonValue>): void {
    Object.assign(this.pending, patch)
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, this.debounceMs)
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const pending = this.pending
    this.pending = {}
    if (!Object.keys(pending).length) return

    this.writing = this.writing.catch(() => {}).then(() => this.setMany(pending))
    await this.writing
  }

  async remove(keys: string[]): Promise<void> {
    if (!keys.length) return
    await this.db.deleteFrom('setting').where('key', 'in', keys).execute()
  }
}

/**
 * 逐 key 导入：只补齐目标库缺失的 key，不覆盖已有值。
 */
export const importMissingSettings = async(
  store: SqliteSettingsStore,
  source: Record<string, JsonValue>,
): Promise<number> => {
  const existing = await store.loadAll()
  const patch: Record<string, JsonValue> = {}
  for (const [key, value] of Object.entries(source)) {
    if (!(key in existing)) patch[key] = value
  }
  const count = Object.keys(patch).length
  if (count) await store.setMany(patch)
  return count
}
