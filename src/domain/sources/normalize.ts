/**
 * 音源结果归一化。
 *
 * 纯函数：NFKC、简繁统一、去版本标签、歌手拆分排序、时长统一毫秒。
 * 归一化结果用于匹配与展示，不修改原始 Provider 数据。
 */

import type { TrackCandidate } from './provider'

/** 常用繁简映射；匹配前统一为简体。 */
export const TRADITIONAL_TO_SIMPLIFIED: Readonly<Record<string, string>> = {
  張: '张',
  學: '学',
  傑: '杰',
  倫: '伦',
  費: '费',
  劉: '刘',
  楊: '杨',
  黃: '黄',
  鄧: '邓',
  葉: '叶',
  蕭: '萧',
  鍾: '钟',
  龍: '龙',
  鳳: '凤',
  愛: '爱',
  夢: '梦',
  時: '时',
  間: '间',
  裡: '里',
  裏: '里',
  說: '说',
  這: '这',
  幾: '几',
  週: '周',
  陳: '陈',
  國: '国',
  華: '华',
  語: '语',
  樂: '乐',
  聲: '声',
  線: '线',
  網: '网',
  遠: '远',
  飛: '飞',
  雲: '云',
  風: '风',
  雨: '雨',
  電: '电',
  頭: '头',
  聽: '听',
  讓: '让',
  還: '还',
  過: '过',
  來: '来',
  會: '会',
  與: '与',
  為: '为',
  無: '无',
  雙: '双',
  歲: '岁',
  記: '记',
  憶: '忆',
  戀: '恋',
  傷: '伤',
  淚: '泪',
  約: '约',
  終: '终',
  於: '于',
  點: '点',
  開: '开',
  關: '关',
  難: '难',
  麼: '么',
}

export const VERSION_TAGS = [
  'live',
  'remix',
  '伴奏',
  'instrumental',
  'cover',
  '翻唱',
  '纯音乐',
  '纯伴奏',
  '现场版',
  '重制版',
  'remaster',
  'remastered',
  'demo',
  'acoustic',
  '不插电',
  '女版',
  '男版',
  'dj版',
  '粤语版',
  '国语版',
  '日语版',
  '英文版',
  'karaoke',
  '卡拉ok',
  '剪辑版',
  '片段',
  '加速版',
  '慢速版',
  'sped up',
  'slowed',
] as const

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const tagAlternation = VERSION_TAGS.map(escapeRegExp).join('|')
const TAG_PATTERN = new RegExp(`(?:${tagAlternation})`, 'i')
const BRACKET_PATTERN = /[（(\[【]([^()（）[\]【】]*)[)）\]】]/g
const TRAILING_TAG_PATTERN = new RegExp(`(?:\\s*[-–—:：]\\s*|\\s+)(?:${tagAlternation})\\s*$`, 'i')
const SINGER_SEPARATOR = /[、&;；|/,，]/

export const normalizeUnicode = (value: string): string =>
  value.normalize('NFKC').replace(/\s+/g, ' ').trim()

export const toSimplified = (value: string): string =>
  [...value].map(char => TRADITIONAL_TO_SIMPLIFIED[char] ?? char).join('')

/** 去掉括号/尾部版本标签，例如 `Song (Live)`、`Song - Remix`、`Song【伴奏】`。 */
export const stripVersionTags = (title: string): string => {
  let result = title.replace(BRACKET_PATTERN, (match, content: string) =>
    TAG_PATTERN.test(content) ? ' ' : match,
  )
  while (TRAILING_TAG_PATTERN.test(result)) {
    result = result.replace(TRAILING_TAG_PATTERN, '')
  }
  return result.replace(/\s+/g, ' ').replace(/[\s\-–—:：]+$/, '').trim()
}

/** 匹配用文本：NFKC + 简体 + 去标签 + 小写。 */
export const normalizeText = (value: string): string =>
  toSimplified(normalizeUnicode(stripVersionTags(value))).toLowerCase()

export const splitSingers = (singer: string): string[] =>
  normalizeUnicode(singer)
    .split(SINGER_SEPARATOR)
    .map(item => item.trim())
    .filter(Boolean)

/** 歌手拆分、去重、排序后以 `、` 连接。 */
export const normalizeSingers = (singer: string): string => {
  const seen = new Set<string>()
  const singers: string[] = []
  for (const item of splitSingers(singer)) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    singers.push(item)
  }
  return singers.sort((a, b) => a.localeCompare(b)).join('、')
}

/** 解析 `mm:ss` / `hh:mm:ss` 为毫秒。 */
export const parseIntervalMs = (interval: string | null | undefined): number | undefined => {
  if (typeof interval !== 'string' || !interval.trim()) return undefined
  const parts = interval.split(':').map(part => Number.parseInt(part, 10))
  if (!parts.length || parts.some(part => Number.isNaN(part))) return undefined
  let seconds = 0
  for (const part of parts) seconds = seconds * 60 + part
  return seconds > 0 ? seconds * 1000 : undefined
}

export const resolveDurationMs = (
  track: Pick<TrackCandidate, 'durationMs' | 'interval'>,
): number => {
  if (typeof track.durationMs === 'number' && Number.isFinite(track.durationMs) && track.durationMs > 0) {
    return Math.round(track.durationMs)
  }
  return parseIntervalMs(track.interval) ?? 0
}

/** 展示前归一化：名称/专辑 NFKC，歌手排序，时长补全。 */
export const normalizeCandidate = (track: TrackCandidate): TrackCandidate => {
  const durationMs = resolveDurationMs(track)
  return {
    ...track,
    name: normalizeUnicode(track.name),
    singer: normalizeSingers(track.singer),
    ...(track.album === undefined ? {} : { album: normalizeUnicode(track.album) }),
    ...(durationMs > 0 ? { durationMs } : {}),
  }
}

export interface TrackFingerprint {
  title: string
  singers: string[]
  album: string
  durationMs: number
}

/** 匹配指纹：标题去版本标签、歌手集合顺序无关、专辑与时长归一化。 */
export const fingerprintTrack = (track: TrackCandidate): TrackFingerprint => ({
  title: normalizeText(track.name),
  singers: splitSingers(track.singer).map(singer => normalizeText(singer)).sort(),
  album: normalizeText(track.album ?? ''),
  durationMs: resolveDurationMs(track),
})
