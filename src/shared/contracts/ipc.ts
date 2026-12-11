// 类型化 IPC 契约：channel 白名单、入参 schema、统一结果形状与发送方校验。
// 该模块保持纯净，不依赖 Electron / Node / DOM，可被单测直接引用。

import { z } from 'zod'
import { DATA_KEYS } from '@common/constants'
import {
  CMMON_EVENT_NAME,
  DISLIKE_EVENT_NAME,
  HOTKEY_RENDERER_EVENT_NAME,
  PLAYER_EVENT_NAME,
  USER_API_RENDERER_EVENT_NAME,
  WIN_LYRIC_RENDERER_EVENT_NAME,
  WIN_MAIN_RENDERER_EVENT_NAME,
} from '@common/ipcNames'
import { playerSnapshotPatchSchema } from './player'
import { diagnosticsExportSchema } from '../diagnostics'
import { webDavConnectionSchema } from '../syncWebdav'

export interface IpcOk<T> {
  __fmdIpc: true
  ok: true
  value: T
}

export interface IpcErr {
  __fmdIpc: true
  ok: false
  error: string
}

export type IpcResult<T = unknown> = IpcOk<T> | IpcErr

export const ipcOk = <T>(value: T): IpcOk<T> => ({ __fmdIpc: true, ok: true, value })

export const toErrorMessage = (err: unknown): string => err instanceof Error ? err.message : String(err)

export const ipcErr = (err: unknown): IpcErr => ({ __fmdIpc: true, ok: false, error: toErrorMessage(err) })

export const isIpcResult = (value: unknown): value is IpcResult => {
  if (typeof value !== 'object' || value === null) return false
  if (!('__fmdIpc' in value) || value.__fmdIpc !== true) return false
  if (!('ok' in value) || typeof value.ok !== 'boolean') return false
  return value.ok ? 'value' in value : typeof (value as { error?: unknown }).error === 'string'
}

type GroupValues<T> = T[keyof T]

export type IpcChannel =
  | GroupValues<typeof CMMON_EVENT_NAME>
  | GroupValues<typeof PLAYER_EVENT_NAME>
  | GroupValues<typeof DISLIKE_EVENT_NAME>
  | GroupValues<typeof WIN_MAIN_RENDERER_EVENT_NAME>
  | GroupValues<typeof WIN_LYRIC_RENDERER_EVENT_NAME>
  | GroupValues<typeof HOTKEY_RENDERER_EVENT_NAME>
  | GroupValues<typeof USER_API_RENDERER_EVENT_NAME>

const channelGroups: Array<Record<string, string>> = [
  CMMON_EVENT_NAME,
  PLAYER_EVENT_NAME,
  DISLIKE_EVENT_NAME,
  WIN_MAIN_RENDERER_EVENT_NAME,
  WIN_LYRIC_RENDERER_EVENT_NAME,
  HOTKEY_RENDERER_EVENT_NAME,
  USER_API_RENDERER_EVENT_NAME,
]

export const IPC_CHANNELS: IpcChannel[] = channelGroups.flatMap(group => Object.values(group) as IpcChannel[])

const channelSet = new Set<string>(IPC_CHANNELS)

export const isKnownIpcChannel = (channel: unknown): channel is IpcChannel => {
  return typeof channel === 'string' && channelSet.has(channel)
}

const noParams = z.undefined()
const record = z.record(z.string(), z.unknown())
const dataKeys = Object.values(DATA_KEYS) as string[]

const dataKey = z.custom<keyof typeof DATA_KEYS>(value => {
  return typeof value === 'string' && dataKeys.includes(value)
})

/**
 * 入参 schema。仅覆盖已知形状的 channel；未列出的 legacy channel 由调用方保持原样，
 * 但仍必须先通过 channel 白名单校验。后续任务可逐步补齐。
 */
const schemas = {
  // common
  [CMMON_EVENT_NAME.get_app_setting]: noParams,
  [CMMON_EVENT_NAME.set_app_setting]: record,
  [CMMON_EVENT_NAME.get_env_params]: noParams,
  [CMMON_EVENT_NAME.clear_env_params_deeplink]: noParams,
  [CMMON_EVENT_NAME.get_system_fonts]: noParams,

  // winMain：窗口与设置
  [WIN_MAIN_RENDERER_EVENT_NAME.fullscreen]: z.boolean(),
  [WIN_MAIN_RENDERER_EVENT_NAME.set_ignore_mouse_events]: z.boolean(),
  [WIN_MAIN_RENDERER_EVENT_NAME.set_power_save_blocker]: z.boolean(),
  [WIN_MAIN_RENDERER_EVENT_NAME.set_window_size]: z.object({
    width: z.number().optional(),
    height: z.number().optional(),
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.show_select_dialog]: record,
  [WIN_MAIN_RENDERER_EVENT_NAME.show_save_dialog]: record,
  [WIN_MAIN_RENDERER_EVENT_NAME.open_dir_in_explorer]: z.string(),

  // winMain：数据缓存
  [WIN_MAIN_RENDERER_EVENT_NAME.get_data]: dataKey,
  [WIN_MAIN_RENDERER_EVENT_NAME.save_data]: z.object({
    path: dataKey,
    data: z.unknown(),
  }),

  // winMain：歌词与音乐缓存
  [WIN_MAIN_RENDERER_EVENT_NAME.get_palyer_lyric]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.get_lyric_raw]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.save_lyric_raw]: z.object({
    id: z.string(),
    lyrics: record,
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.get_lyric_edited]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.save_lyric_edited]: z.object({
    id: z.string(),
    lyrics: record,
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.remove_lyric_edited]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.get_music_url]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.save_music_url]: z.object({
    id: z.string(),
    url: z.string(),
  }),

  // winMain：其他音源与用户音源
  [WIN_MAIN_RENDERER_EVENT_NAME.get_other_source]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.save_other_source]: z.object({
    id: z.string(),
    list: z.array(z.unknown()),
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.import_user_api]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.remove_user_api]: z.array(z.string()),
  [WIN_MAIN_RENDERER_EVENT_NAME.set_user_api]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.user_api_set_allow_update_alert]: z.object({
    id: z.string(),
    enable: z.boolean(),
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.request_user_api]: z.object({
    requestKey: z.string(),
    data: z.unknown(),
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.request_user_api_cancel]: z.string(),

  // winMain：主题
  [WIN_MAIN_RENDERER_EVENT_NAME.get_themes]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.save_theme]: record,
  [WIN_MAIN_RENDERER_EVENT_NAME.remove_theme]: z.string(),

  // winMain：下载列表
  [WIN_MAIN_RENDERER_EVENT_NAME.download_list_get]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.download_list_add]: z.object({
    list: z.array(z.unknown()),
    addMusicLocationType: z.string(),
  }),
  [WIN_MAIN_RENDERER_EVENT_NAME.download_list_update]: z.array(z.unknown()),
  [WIN_MAIN_RENDERER_EVENT_NAME.download_list_remove]: z.array(z.string()),
  [WIN_MAIN_RENDERER_EVENT_NAME.download_list_clear]: noParams,

  // winMain：播放状态同步
  [WIN_MAIN_RENDERER_EVENT_NAME.player_status]: record,
  [WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_update]: playerSnapshotPatchSchema,
  [WIN_MAIN_RENDERER_EVENT_NAME.player_snapshot_get]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.open_api_action]: record,

  // winMain：同步
  [WIN_MAIN_RENDERER_EVENT_NAME.sync_get_server_devices]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.sync_remove_server_device]: z.string(),
  [WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_test]: webDavConnectionSchema,
  [WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_status]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.sync_webdav_sync]: noParams,

  // winMain：诊断
  [WIN_MAIN_RENDERER_EVENT_NAME.diagnostics_get]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.diagnostics_export]: diagnosticsExportSchema,

  // winMain：空参窗口事件
  [WIN_MAIN_RENDERER_EVENT_NAME.quit]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.close]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.min]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.max]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.min_toggle]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.hide_toggle]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.focus]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.inited]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.open_dev_tools]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.clear_cache]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.get_cache_size]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.get_hot_key]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.get_user_api_list]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.get_user_api_status]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.get_sound_effect_eq_preset]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.save_sound_effect_eq_preset]: z.array(z.unknown()),
  [WIN_MAIN_RENDERER_EVENT_NAME.get_sound_effect_convolution_preset]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.save_sound_effect_convolution_preset]: z.array(z.unknown()),
  [WIN_MAIN_RENDERER_EVENT_NAME.update_check]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.update_download_update]: noParams,
  [WIN_MAIN_RENDERER_EVENT_NAME.quit_update]: noParams,

  // winMain：歌词窗口配置
  [WIN_LYRIC_RENDERER_EVENT_NAME.get_config]: noParams,
  [WIN_LYRIC_RENDERER_EVENT_NAME.set_config]: record,
  [WIN_LYRIC_RENDERER_EVENT_NAME.set_win_bounds]: record,
  [WIN_LYRIC_RENDERER_EVENT_NAME.request_main_window_channel]: noParams,
  [WIN_LYRIC_RENDERER_EVENT_NAME.mouse_enter_leave]: z.boolean(),

  // hotKey
  [HOTKEY_RENDERER_EVENT_NAME.enable]: z.boolean(),
  [HOTKEY_RENDERER_EVENT_NAME.status]: noParams,
  [HOTKEY_RENDERER_EVENT_NAME.set_config]: record,
} satisfies Partial<Record<IpcChannel, z.ZodType>>

const schemaMap = schemas as Partial<Record<IpcChannel, z.ZodType>>

export type IpcParseResult =
  | { ok: true, value: unknown }
  | { ok: false, error: string }

export const parseIpcPayload = (channel: string, params: unknown): IpcParseResult => {
  if (!isKnownIpcChannel(channel)) return { ok: false, error: `Unknown IPC channel: ${channel}` }

  const schema = schemaMap[channel]
  if (!schema) return { ok: true, value: params }

  const result = schema.safeParse(params)
  if (!result.success) {
    const issue = result.error.issues[0]
    return {
      ok: false,
      error: `Invalid payload for ${channel}: ${issue?.message ?? 'invalid'}`,
    }
  }
  return { ok: true, value: result.data }
}

/**
 * 发送方校验：只信任应用自身的渲染页面（打包后的 file:// 页面或开发服务器页面）。
 */
export const isTrustedRendererUrl = (url: string, devUrl?: string): boolean => {
  if (!url) return false
  if (url.startsWith('file://')) return true
  return Boolean(devUrl) && url.startsWith(devUrl as string)
}
