/**
 * 渲染层共享的音源健康度实例。
 * 聚合器接线后通过 `sourceHealth` 记录结果，设置页读取快照展示状态。
 */

import { SourceHealthMonitor } from '@domain/sources/health'

export const BUILTIN_SOURCE_NAMES: Readonly<Record<string, string>> = {
  kw: '酷我音乐',
  kg: '酷狗音乐',
  tx: 'QQ音乐',
  wy: '网易音乐',
  mg: '咪咕音乐',
  bd: '百度音乐',
}

export const sourceHealth = new SourceHealthMonitor()
