/**
 * 插件 manifest 解析与权限摘要。
 *
 * 对应 docs/providers.md §5：id/name/version/apiVersion/permissions/entry/sha256。
 */

import { z } from 'zod'

export const SUPPORTED_PLUGIN_API_VERSION = 1

export const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/
export const PLUGIN_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9a-z.-]+)?$/i
export const PLUGIN_ENTRY_PATTERN = /^(?!.*\.\.)(?:[\w.-]+\/)*[\w.-]+\.(?:js|mjs)$/
export const PLUGIN_SHA256_PATTERN = /^[a-f0-9]{64}$/i
const HOST_PATTERN = /^(?:\*|\*\.[a-z0-9.-]+|[a-z0-9.-]+)$/

export const PLUGIN_ACTIONS = ['musicUrl', 'lyric', 'pic'] as const
export type PluginAction = (typeof PLUGIN_ACTIONS)[number]

export interface PluginPermissions {
  network: string[]
  actions: PluginAction[]
}

export interface PluginManifest {
  id: string
  name: string
  version: string
  apiVersion: number
  permissions: PluginPermissions
  entry: string
  sha256: string
}

export interface PluginPermissionSummary extends PluginPermissions {
  warnings: string[]
}

const normalizeNetworkPattern = (value: string): string => {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split('/')[0]
    ?.replace(/\.$/, '') ?? ''
}

const networkSchema = z.string()
  .transform(normalizeNetworkPattern)
  .refine(value => value.length > 0 && HOST_PATTERN.test(value), 'invalid network host pattern')

const actionSchema = z.enum(PLUGIN_ACTIONS)

const manifestSchema = z.object({
  id: z.string().regex(PLUGIN_ID_PATTERN, 'invalid plugin id'),
  name: z.string().trim().min(1).max(64),
  version: z.string().regex(PLUGIN_VERSION_PATTERN, 'invalid plugin version'),
  apiVersion: z.number().int().positive(),
  permissions: z.object({
    network: z.array(networkSchema).max(64).optional(),
    actions: z.array(actionSchema).max(PLUGIN_ACTIONS.length).optional(),
  }).optional(),
  entry: z.string().regex(PLUGIN_ENTRY_PATTERN, 'invalid entry path'),
  sha256: z.string().regex(PLUGIN_SHA256_PATTERN, 'invalid sha256'),
})

export const parsePluginManifest = (input: unknown): PluginManifest => {
  const result = manifestSchema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new Error(`Invalid plugin manifest: ${issue?.path.join('.') ?? ''} ${issue?.message ?? 'invalid'}`.trim())
  }
  const data = result.data
  if (data.apiVersion !== SUPPORTED_PLUGIN_API_VERSION) {
    throw new Error(`Unsupported plugin apiVersion: ${data.apiVersion}`)
  }

  return {
    id: data.id,
    name: data.name,
    version: data.version,
    apiVersion: data.apiVersion,
    permissions: {
      network: [...new Set(data.permissions?.network ?? [])],
      actions: [...new Set(data.permissions?.actions ?? [])],
    },
    entry: data.entry,
    sha256: data.sha256.toLowerCase(),
  }
}

/** 设置页/安装确认弹窗使用的权限摘要。 */
export const summarizePluginPermissions = (manifest: PluginManifest): PluginPermissionSummary => {
  const warnings: string[] = []
  if (manifest.permissions.network.includes('*')) warnings.push('network-wildcard')
  return {
    network: [...manifest.permissions.network],
    actions: [...manifest.permissions.actions],
    warnings,
  }
}
