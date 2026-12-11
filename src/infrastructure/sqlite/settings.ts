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

export interface SqliteSettingsStoreOptions {
  debounceMs?: number
  now?: () => number
}

export class SqliteSettingsStore {
  private readonly debounceMs: number
  private readonly now: () => number
  private pending: Record<string, JsonValue> = {}
  private timer: ReturnType<typeof setTimeout> | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly db: SqliteKysely, options: SqliteSettingsStoreOptions = {}) {
    this.debounceMs = options.debounceMs ?? 200
    this.now = options.now ?? Date.now
  }

  async loadAll(): Promise<Record<string, JsonValue>> {
    const rows = await this.db.selectFrom('setting').select(['key', 'value_json']).execute()
    const result: Record<string, JsonValue> = {}
    for (const row of rows) {
      // 以 __ 开头的 key 为内部元数据（如迁移标记），不作为业务设置返回
      if (row.key.startsWith('__')) continue
      try {
        const parsed: unknown = JSON.parse(row.value_json)
        const checked = jsonValueSchema.safeParse(parsed)
        if (checked.success) result[row.key] = checked.data
      } catch {
        // 损坏的单条设置跳过，不影响其他 key
      }
    }
    return result
  }

  async get(key: string): Promise<JsonValue | undefined> {
    const row = await this.db.selectFrom('setting')
      .select('value_json')
      .where('key', '=', key)
      .executeTakeFirst()
    if (!row) return undefined
    try {
      const checked = jsonValueSchema.safeParse(JSON.parse(row.value_json))
      return checked.success ? checked.data : undefined
    } catch {
      return undefined
    }
  }

  async setMany(patch: Record<string, JsonValue>): Promise<void> {
    const entries = Object.entries(patch)
    if (!entries.length) return
    const updatedAt = this.now()

    await this.db.transaction().execute(async(trx) => {
      for (const [key, value] of entries) {
        const valueJson = JSON.stringify(value)
        await trx.insertInto('setting')
          .values({ key, value_json: valueJson, updated_at: updatedAt, hlc: null })
          .onConflict(oc => oc.column('key').doUpdateSet({ value_json: valueJson, updated_at: updatedAt }))
          .execute()
      }
    })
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

    this.writing = this.writing.then(() => this.setMany(pending))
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
