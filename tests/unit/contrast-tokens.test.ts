/*
 * 对比度回归门禁（docs/design-system.md §10）。
 *
 * 背景：2026-12 深色主题审查发现，文字三档的旧值（dark muted 62% / faint 40%）在
 * 悬停玻璃与表头上跌破 WCAG AA，且 WCAG 单口径对"深底中灰文字"过宽——
 * muted 62% 有 6.7:1 却只有 APCA Lc 53（感知上就是"发灰"）。因此文字三档按
 * WCAG + APCA 双口径校准，本测试把两套口径都固化下来。
 *
 * 做法：直接读 glass.css 提取各 scheme 的实际混合比例（防止测试与 CSS 漂移），
 * 读主题 JSON 取墨色/主色/场景基色，按材质合成链（scene.ts + glass.css）复现
 * 最不利背景，断言每种文字角色都达标。改文字令牌必须过这道门禁。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import themeIndex from '../../src/common/theme/index.json'

// ---------- 色彩数学 ----------

const toLinear = (v: number): number => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

const luminance = (rgb: readonly number[]): number =>
  0.2126 * toLinear(rgb[0]!) + 0.7152 * toLinear(rgb[1]!) + 0.0722 * toLinear(rgb[2]!)

const wcag = (fg: readonly number[], bg: readonly number[]): number => {
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

/** APCA 0.1.9（W3 公开公式），返回 |Lc| */
const apca = (fg: readonly number[], bg: readonly number[]): number => {
  const fclamp = (y: number) => (y >= 0.022 ? y : y + Math.pow(0.022 - y, 1.4))
  const yTxt = fclamp(luminance(fg))
  const yBg = fclamp(luminance(bg))
  const out =
    yBg >= yTxt
      ? (Math.pow(yBg, 0.56) - Math.pow(yTxt, 0.57)) * 1.14
      : (Math.pow(yBg, 0.65) - Math.pow(yTxt, 0.62)) * 1.14
  return Math.abs(out) < 0.1 ? 0 : Math.abs(out * 100)
}

/** 半透明前景合成到底色 */
const over = (fg: readonly number[], alpha: number, bg: readonly number[]): number[] =>
  fg.map((c, i) => c * alpha + bg[i]! * (1 - alpha))

/** 两个不透明色按 srgb 混合 */
const mix = (a: readonly number[], ratio: number, b: readonly number[]): number[] =>
  a.map((c, i) => c * ratio + b[i]! * (1 - ratio))

/** 支持 `#rrggbb` 与 `rgb(r, g, b)` 两种格式（主题 JSON 里两者都有） */
const hexToRgb = (value: string): number[] => {
  if (value.startsWith('rgb')) {
    const parts = value.match(/\d+/g)
    if (!parts || parts.length < 3) throw new Error(`无法解析颜色: ${value}`)
    return parts.slice(0, 3).map((v) => Number(v))
  }
  const hex = value.slice(1)
  const expanded = hex.length == 3 ? [...hex].map((c) => c + c).join('') : hex
  const n = Number.parseInt(expanded, 16)
  if (Number.isNaN(n)) throw new Error(`无法解析颜色: ${value}`)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// ---------- 令牌提取 ----------

const glassCss = readFileSync(resolve(__dirname, '../../src/renderer/styles/glass.css'), 'utf8')

const lightStart = glassCss.indexOf("[data-theme='light']")
if (lightStart < 0) throw new Error('glass.css: 找不到 light scheme 块')
const darkBlock = glassCss.slice(0, lightStart)
const lightBlock = glassCss.slice(lightStart)

/** 从 scheme 块里取文字令牌的墨色不透明度（%）：支持 `var(--fmd-ink)`（=100）与 color-mix 两种写法 */
const inkAlpha = (block: string, token: string): number => {
  const decl = block.match(new RegExp(`--${token}: ([^;]+);`))
  if (!decl) throw new Error(`glass.css: 找不到 --${token} 声明`)
  const value = decl[1]!.trim()
  if (value == 'var(--fmd-ink)') return 100
  const m = value.match(/^color-mix\(in srgb, var\(--fmd-ink\) (\d+(?:\.\d+)?)%/)
  if (!m) throw new Error(`glass.css: --${token} 不是墨色混合（实际 ${value}）`)
  return Number(m[1])
}

/** 从 scheme 块里取 color-mix(in srgb, var(--fmd-accent) N%, X) 的 N 与终止色 */
const accentMix = (block: string): { ratio: number; tail: string } => {
  const decl = block.match(/--fmd-accent-ink: ([^;]+);/)
  if (!decl) throw new Error('glass.css: 找不到 --fmd-accent-ink 声明')
  const m = decl[1]!.trim().match(/ (\d+(?:\.\d+)?)%, (.+)\)$/)
  if (!m) throw new Error(`glass.css: --fmd-accent-ink 不是预期的 color-mix 结构（实际 ${decl[1]!.trim()}）`)
  return { ratio: Number(m[1]) / 100, tail: m[2]!.trim() }
}

/**
 * 从 scheme 块里取角标令牌的混合定义：
 * `--fmd-badge-warm: color-mix(in srgb, var(--color-badge-secondary, …) N%, X)`
 * 返回 N/100 与终止色 X（dark 为 `#fff`、light 为 `var(--fmd-ink)`）。
 */
const badgeMix = (block: string, token: string): { ratio: number; tail: string } => {
  const decl = block.match(new RegExp(`--${token}: ([^;]+);`))
  if (!decl) throw new Error(`glass.css: 找不到 --${token} 声明`)
  const m = decl[1]!.trim().match(/ (\d+(?:\.\d+)?)%, (.+)\)$/)
  if (!m) throw new Error(`glass.css: --${token} 不是预期的 color-mix 结构（实际 ${decl[1]!.trim()}）`)
  return { ratio: Number(m[1]) / 100, tail: m[2]!.trim() }
}

const dark = {
  foreground: inkAlpha(darkBlock, 'fmd-foreground'),
  muted: inkAlpha(darkBlock, 'fmd-muted'),
  faint: inkAlpha(darkBlock, 'fmd-faint'),
  lrcIdle: inkAlpha(darkBlock, 'fmd-lrc-idle'),
  accent: accentMix(darkBlock),
  badgeWarm: badgeMix(darkBlock, 'fmd-badge-warm'),
  badgeAlt: badgeMix(darkBlock, 'fmd-badge-alt'),
}
const light = {
  foreground: inkAlpha(lightBlock, 'fmd-foreground'),
  muted: inkAlpha(lightBlock, 'fmd-muted'),
  faint: inkAlpha(lightBlock, 'fmd-faint'),
  lrcIdle: inkAlpha(lightBlock, 'fmd-lrc-idle'),
  accent: accentMix(lightBlock),
  badgeWarm: badgeMix(lightBlock, 'fmd-badge-warm'),
  badgeAlt: badgeMix(lightBlock, 'fmd-badge-alt'),
}

// ---------- 材质合成链（复现 scene.ts + glass.css 的最不利背景） ----------

interface ThemeLike {
  id: string
  isDark: boolean
  config: {
    themeColors: Record<string, string>
    extInfo: Record<string, string>
    scene: { scheme: string; top: string; mid: string; bottom: string }
  }
}

const themes = themeIndex as unknown as ThemeLike[]

/** 场景中部（列表面板后面最不利的一段） */
const sceneMid = (t: ThemeLike): number[] => hexToRgb(t.config.scene.mid)

/** 磨砂面板：--fmd-sheet（场景底 58%）叠场景 + sheen 白 7.5%（150px 渐隐取均值 3.5%） */
const panelBg = (t: ThemeLike): number[] => {
  const over2 = over(hexToRgb(t.config.scene.bottom), 0.58, sceneMid(t))
  return over([255, 255, 255], 0.035, over2)
}

/** 悬停玻璃（导航片/控件）：白 19% 叠场景中部——次级文字最不利的背景 */
const hoverGlassBg = (t: ThemeLike): number[] => over([255, 255, 255], 0.19, sceneMid(t))

/** 角标胶囊底：--fmd-pill（dark 白 10% / light 墨 7%）叠在面板上 */
const pillBg = (t: ThemeLike): number[] => {
  const panel = panelBg(t)
  return t.isDark ? over([255, 255, 255], 0.1, panel) : over(hexToRgb(t.config.themeColors['--color-1000']!), 0.07, panel)
}

describe('文字令牌混合比例（glass.css）', () => {
  it('dark：muted 78% / faint 55% / lrc-idle 55% / foreground 94%', () => {
    expect(dark.foreground).toBe(94)
    expect(dark.muted).toBe(78)
    expect(dark.faint).toBe(55)
    expect(dark.lrcIdle).toBe(55)
  })

  it('light：muted 78% / faint 68% / lrc-idle 58% / foreground 100%', () => {
    expect(light.foreground).toBe(100)
    expect(light.muted).toBe(78)
    expect(light.faint).toBe(68)
    expect(light.lrcIdle).toBe(58)
  })
})

describe('对比度门禁：五套主题 × 材质背景（WCAG AA + APCA）', () => {
  for (const t of themes) {
    const scheme = t.isDark ? dark : light
    const ink = hexToRgb(t.config.themeColors['--color-1000']!)
    const panel = panelBg(t)
    const hover = hoverGlassBg(t)
    const fgOn = (alpha: number, bg: number[]) => over(ink, alpha / 100, bg)

    it(`${t.name}：正文在面板与悬停玻璃上达 AA + APCA 正文级`, () => {
      expect(wcag(fgOn(scheme.foreground, panel), panel)).toBeGreaterThanOrEqual(4.5)
      expect(apca(fgOn(scheme.foreground, panel), panel)).toBeGreaterThanOrEqual(75)
      expect(wcag(fgOn(scheme.foreground, hover), hover)).toBeGreaterThanOrEqual(4.5)
    })

    it(`${t.name}：次级文字（muted）在悬停玻璃（最不利底）上不跌破 AA，APCA ≥ 55`, () => {
      expect(wcag(fgOn(scheme.muted, hover), hover)).toBeGreaterThanOrEqual(4.5)
      expect(apca(fgOn(scheme.muted, hover), hover)).toBeGreaterThanOrEqual(55)
    })

    it(`${t.name}：弱化文字（faint）在面板上达 AA`, () => {
      expect(wcag(fgOn(scheme.faint, panel), panel)).toBeGreaterThanOrEqual(4.5)
    })

    it(`${t.name}：歌词未唱行（大字展示文）APCA ≥ 45 且 WCAG ≥ 3`, () => {
      const fg = fgOn(scheme.lrcIdle, panel)
      expect(apca(fg, panel)).toBeGreaterThanOrEqual(45)
      expect(wcag(fg, panel)).toBeGreaterThanOrEqual(3)
    })

    it(`${t.name}：accent-ink（作文字用的主题色）在面板上达 AA`, () => {
      const accent = hexToRgb(t.config.themeColors['--color-primary']!)
      const tail = scheme.accent.tail
      const target = tail === 'var(--fmd-ink)' ? ink : hexToRgb(tail.startsWith('#') ? tail : '#ffffff')
      const accentInk = mix(accent, scheme.accent.ratio, target)
      expect(wcag(accentInk, panel)).toBeGreaterThanOrEqual(4.5)
    })

    it(`${t.name}：音质/来源角标色在胶囊底上达 AA`, () => {
      const pill = pillBg(t)
      const warm = hexToRgb(t.config.extInfo['--color-badge-secondary']!)
      const alt = hexToRgb(t.config.extInfo['--color-badge-tertiary']!)
      // 比例直接取自 glass.css 的 --fmd-badge-warm/--fmd-badge-alt，防 CSS 与测试漂移
      const toRgb = (value: string) => (value.startsWith('#') ? hexToRgb(value) : value == 'var(--fmd-ink)' ? ink : hexToRgb('#ffffff'))
      const warmInk = mix(warm, scheme.badgeWarm.ratio, toRgb(scheme.badgeWarm.tail))
      const altInk = mix(alt, scheme.badgeAlt.ratio, toRgb(scheme.badgeAlt.tail))
      expect(wcag(warmInk, pill)).toBeGreaterThanOrEqual(4.5)
      expect(wcag(altInk, pill)).toBeGreaterThanOrEqual(4.5)
    })
  }
})
