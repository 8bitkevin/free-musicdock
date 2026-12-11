/**
 * 跨源歌曲匹配与置信度。
 *
 * 优先级：ISRC → 标题 + 歌手集合 + 时长 → 标题 + 歌手包含 + 专辑 → 标题 + 宽松时长。
 * 置信度低于 0.7 时不自动换源，交给用户确认。
 */

import { fingerprintTrack, type TrackFingerprint } from './normalize'
import type { TrackCandidate } from './provider'

export const DEFAULT_MATCH_DURATION_MS = 3000
export const DEFAULT_LOOSE_DURATION_MS = 5000
export const DEFAULT_MIN_AUTO_CONFIDENCE = 0.7

export const MATCH_CONFIDENCE = {
  ISRC: 1,
  EXACT: 0.95,
  ALBUM_MISMATCH: 0.85,
  PARTIAL_SINGER: 0.7,
  TITLE_DURATION: 0.5,
  NONE: 0,
} as const

export type MatchReason = 'isrc' | 'exact' | 'album-mismatch' | 'partial-singer' | 'title-duration' | 'none'

export interface MatchResult {
  track: TrackCandidate
  confidence: number
  reason: MatchReason
  /** 达到自动换源阈值。 */
  autoSwitch: boolean
}

export interface MatchOptions {
  /** 自动换源阈值，默认 0.7。 */
  minConfidence?: number
  /** 严格时长容差，默认 3 s。 */
  durationToleranceMs?: number
  /** 宽松时长容差，默认 5 s。 */
  looseDurationToleranceMs?: number
}

interface ResolvedOptions {
  minConfidence: number
  durationToleranceMs: number
  looseDurationToleranceMs: number
}

const resolveOptions = (options: MatchOptions): ResolvedOptions => ({
  minConfidence: options.minConfidence ?? DEFAULT_MIN_AUTO_CONFIDENCE,
  durationToleranceMs: Math.max(0, options.durationToleranceMs ?? DEFAULT_MATCH_DURATION_MS),
  looseDurationToleranceMs: Math.max(0, options.looseDurationToleranceMs ?? DEFAULT_LOOSE_DURATION_MS),
})

const normalizeIsrc = (isrc: string | undefined): string =>
  typeof isrc === 'string' ? isrc.trim().toUpperCase() : ''

const sameSingerSet = (a: readonly string[], b: readonly string[]): boolean => {
  if (a.length !== b.length) return false
  return a.every((singer, index) => singer === b[index])
}

const containsSingerSet = (a: readonly string[], b: readonly string[]): boolean => {
  if (!a.length || !b.length) return false
  const [small, large] = a.length <= b.length ? [a, b] : [b, a]
  return small.every(singer => large.includes(singer))
}

const durationDiff = (a: TrackFingerprint, b: TrackFingerprint): number => {
  if (a.durationMs <= 0 || b.durationMs <= 0) return Number.POSITIVE_INFINITY
  return Math.abs(a.durationMs - b.durationMs)
}

/** 计算单个候选的置信度；未命中返回 confidence 0 / reason none。 */
export const matchCandidate = (
  target: TrackCandidate,
  candidate: TrackCandidate,
  options: MatchOptions = {},
): MatchResult => {
  const resolved = resolveOptions(options)
  const targetFingerprint = fingerprintTrack(target)
  const candidateFingerprint = fingerprintTrack(candidate)

  const targetIsrc = normalizeIsrc(target.isrc)
  const candidateIsrc = normalizeIsrc(candidate.isrc)
  if (targetIsrc && targetIsrc === candidateIsrc) {
    return {
      track: candidate,
      confidence: MATCH_CONFIDENCE.ISRC,
      reason: 'isrc',
      autoSwitch: MATCH_CONFIDENCE.ISRC >= resolved.minConfidence,
    }
  }

  if (!targetFingerprint.title || targetFingerprint.title !== candidateFingerprint.title) {
    return { track: candidate, confidence: MATCH_CONFIDENCE.NONE, reason: 'none', autoSwitch: false }
  }

  const diff = durationDiff(targetFingerprint, candidateFingerprint)
  const sameSingers = sameSingerSet(targetFingerprint.singers, candidateFingerprint.singers)
  const sameAlbum = targetFingerprint.album === candidateFingerprint.album

  if (sameSingers && diff <= resolved.durationToleranceMs) {
    const confidence = sameAlbum ? MATCH_CONFIDENCE.EXACT : MATCH_CONFIDENCE.ALBUM_MISMATCH
    return {
      track: candidate,
      confidence,
      reason: sameAlbum ? 'exact' : 'album-mismatch',
      autoSwitch: confidence >= resolved.minConfidence,
    }
  }

  if (
    containsSingerSet(targetFingerprint.singers, candidateFingerprint.singers) &&
    sameAlbum &&
    diff <= resolved.durationToleranceMs
  ) {
    return {
      track: candidate,
      confidence: MATCH_CONFIDENCE.PARTIAL_SINGER,
      reason: 'partial-singer',
      autoSwitch: MATCH_CONFIDENCE.PARTIAL_SINGER >= resolved.minConfidence,
    }
  }

  if (diff <= resolved.looseDurationToleranceMs) {
    return {
      track: candidate,
      confidence: MATCH_CONFIDENCE.TITLE_DURATION,
      reason: 'title-duration',
      autoSwitch: MATCH_CONFIDENCE.TITLE_DURATION >= resolved.minConfidence,
    }
  }

  return { track: candidate, confidence: MATCH_CONFIDENCE.NONE, reason: 'none', autoSwitch: false }
}

/** 返回全部命中候选，按置信度降序、同分保持输入顺序。 */
export const matchTracks = (
  target: TrackCandidate,
  candidates: readonly TrackCandidate[],
  options: MatchOptions = {},
): MatchResult[] => {
  return candidates
    .map(candidate => matchCandidate(target, candidate, options))
    .filter(result => result.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence)
}

export const findBestMatch = (
  target: TrackCandidate,
  candidates: readonly TrackCandidate[],
  options: MatchOptions = {},
): MatchResult | null => matchTracks(target, candidates, options)[0] ?? null
