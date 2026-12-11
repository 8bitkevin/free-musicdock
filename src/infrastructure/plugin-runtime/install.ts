/**
 * 插件安装状态：安装前校验 sha256，支持启用/禁用/回滚/卸载。
 * 只保留当前版本与上一版本，回滚可撤销最近一次安装。
 */

import { verifyPluginIntegrity } from './integrity'
import type { PluginManifest } from './manifest'

export interface PluginSnapshot {
  manifest: PluginManifest
  script: string
  checksum: string
}

export interface InstalledPlugin extends PluginSnapshot {
  enabled: boolean
  installedAt: number
  previous: PluginSnapshot | null
}

const cloneManifest = (manifest: PluginManifest): PluginManifest => ({
  ...manifest,
  permissions: {
    network: [...manifest.permissions.network],
    actions: [...manifest.permissions.actions],
  },
})

const cloneSnapshot = (snapshot: PluginSnapshot): PluginSnapshot => ({
  manifest: cloneManifest(snapshot.manifest),
  script: snapshot.script,
  checksum: snapshot.checksum,
})

const clonePlugin = (plugin: InstalledPlugin): InstalledPlugin => ({
  ...cloneSnapshot(plugin),
  enabled: plugin.enabled,
  installedAt: plugin.installedAt,
  previous: plugin.previous ? cloneSnapshot(plugin.previous) : null,
})

export class PluginInstallStore {
  private readonly plugins = new Map<string, InstalledPlugin>()
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  install(manifest: PluginManifest, script: string): InstalledPlugin {
    if (!verifyPluginIntegrity(script, manifest.sha256)) {
      throw new Error(`Plugin checksum mismatch: ${manifest.id}`)
    }

    const existing = this.plugins.get(manifest.id)
    const plugin: InstalledPlugin = {
      manifest: cloneManifest(manifest),
      script,
      checksum: manifest.sha256.toLowerCase(),
      enabled: true,
      installedAt: this.now(),
      previous: existing
        ? { manifest: cloneManifest(existing.manifest), script: existing.script, checksum: existing.checksum }
        : null,
    }
    this.plugins.set(manifest.id, plugin)
    return clonePlugin(plugin)
  }

  get(id: string): InstalledPlugin | null {
    const plugin = this.plugins.get(id)
    return plugin ? clonePlugin(plugin) : null
  }

  list(): InstalledPlugin[] {
    return [...this.plugins.values()]
      .map(clonePlugin)
      .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id))
  }

  enable(id: string): boolean {
    const plugin = this.plugins.get(id)
    if (!plugin) return false
    plugin.enabled = true
    return true
  }

  disable(id: string): boolean {
    const plugin = this.plugins.get(id)
    if (!plugin) return false
    plugin.enabled = false
    return true
  }

  /** 回滚到上一版本；回滚后再次调用可恢复被撤销的版本。 */
  rollback(id: string): boolean {
    const plugin = this.plugins.get(id)
    const previous = plugin?.previous
    if (!plugin || !previous) return false

    const current: PluginSnapshot = {
      manifest: cloneManifest(plugin.manifest),
      script: plugin.script,
      checksum: plugin.checksum,
    }
    plugin.manifest = cloneManifest(previous.manifest)
    plugin.script = previous.script
    plugin.checksum = previous.checksum
    plugin.previous = current
    plugin.installedAt = this.now()
    return true
  }

  uninstall(id: string): boolean {
    return this.plugins.delete(id)
  }

  clear(): void {
    this.plugins.clear()
  }
}
