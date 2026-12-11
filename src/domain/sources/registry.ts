/**
 * 音源注册表。
 *
 * 负责注册、启停、优先级排序与能力过滤；不发起网络请求。
 * 优先级数字越大越靠前，同优先级按注册顺序稳定排序。
 */

import { AppError } from '../error'
import type { Capability, MusicProvider } from './provider'

export interface RegisterOptions {
  /** 默认 0，越大越优先。 */
  priority?: number
  /** 默认 true。 */
  enabled?: boolean
}

interface RegistryEntry {
  provider: MusicProvider
  priority: number
  enabled: boolean
  order: number
}

export class SourceRegistry {
  private readonly entries = new Map<string, RegistryEntry>()
  private nextOrder = 0

  register(provider: MusicProvider, options: RegisterOptions = {}): void {
    if (!provider.id) {
      throw new AppError({ code: 'INVALID_INPUT', message: 'provider.id is required' })
    }
    if (this.entries.has(provider.id)) {
      throw new AppError({
        code: 'INVALID_INPUT',
        message: `provider already registered: ${provider.id}`,
        details: { providerId: provider.id },
      })
    }
    const priority = options.priority ?? 0
    if (!Number.isFinite(priority)) {
      throw new AppError({
        code: 'INVALID_INPUT',
        message: `invalid priority for provider ${provider.id}`,
        details: { providerId: provider.id, priority },
      })
    }
    this.entries.set(provider.id, {
      provider,
      priority,
      enabled: options.enabled ?? true,
      order: this.nextOrder,
    })
    this.nextOrder += 1
  }

  unregister(id: string): boolean {
    return this.entries.delete(id)
  }

  clear(): void {
    this.entries.clear()
    this.nextOrder = 0
  }

  get(id: string): MusicProvider | undefined {
    return this.entries.get(id)?.provider
  }

  has(id: string): boolean {
    return this.entries.has(id)
  }

  get size(): number {
    return this.entries.size
  }

  setEnabled(id: string, enabled: boolean): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    entry.enabled = enabled
    return true
  }

  isEnabled(id: string): boolean {
    return this.entries.get(id)?.enabled ?? false
  }

  /** 全部 Provider，按优先级排序（包含被禁用的）。 */
  list(): MusicProvider[] {
    return this.sorted().map(entry => entry.provider)
  }

  /** 已启用的 Provider，按优先级排序。 */
  enabled(): MusicProvider[] {
    return this.sorted()
      .filter(entry => entry.enabled)
      .map(entry => entry.provider)
  }

  /** 已启用且具备指定能力的 Provider，按优先级排序。 */
  withCapability(capability: Capability): MusicProvider[] {
    return this.sorted()
      .filter(entry => entry.enabled && entry.provider.capabilities.has(capability))
      .map(entry => entry.provider)
  }

  private sorted(): RegistryEntry[] {
    return [...this.entries.values()].sort(
      (a, b) => b.priority - a.priority || a.order - b.order,
    )
  }
}
