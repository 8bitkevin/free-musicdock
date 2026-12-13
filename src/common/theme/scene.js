// 自定义主题没有手工调校的场景，按主色与明暗派生一套，保证同样有景深、可被玻璃折射。

/** 'rgb(r, g, b)' → [h(0–360), s(0–1), l(0–1)] */
const rgbToHsl = rgb => {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(n => Number(n) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d == 0) return [0, 0, l]
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = max == r ? (g - b) / d : max == g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return [h < 0 ? h + 360 : h, s, l]
}
const hsl = (h, s, l) => `hsl(${Math.round((h % 360 + 360) % 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`

/**
 * @param {string} primary 主题主色，'rgb(r, g, b)'
 * @param {boolean} isDark 是否深色主题
 * @returns {FMD.ThemeScene}
 */
export const deriveScene = (primary, isDark) => {
  let h = 260
  let s = 0.6
  try {
    [h, s] = rgbToHsl(primary)
  } catch {
    // 主色无法解析时回退到默认紫
    h = 260
    s = 0.6
  }
  const sat = Math.max(s, 0.45)
  if (isDark) {
    return {
      scheme: 'dark', seed: Math.round(h) + 11, bokeh: 24,
      top: hsl(h, sat * 0.55, 0.36), mid: hsl(h, sat * 0.6, 0.22), bottom: hsl(h + 8, sat * 0.62, 0.085),
      glow: hsl(h, sat, 0.86), warm: hsl(28, 0.8, 0.72), warmShare: 0.2,
      blobs: [
        [0.0, -0.06, 0.36, 0.46, hsl(h + 30, sat, 0.7), 0.14],
        [0.66, 0.04, 0.5, 0.5, hsl(h, sat, 0.66), 0.36],
        [1.04, 0.5, 0.4, 0.56, hsl(h - 18, sat, 0.6), 0.38],
        [-0.06, 0.46, 0.3, 0.3, hsl(h + 40, sat, 0.64), 0.2],
        [0.14, 1.0, 0.5, 0.34, hsl(h + 44, sat, 0.68), 0.26],
        [0.92, 1.04, 0.42, 0.3, hsl(h - 36, sat, 0.66), 0.24],
      ],
    }
  }
  return {
    scheme: 'light', seed: Math.round(h) + 29, bokeh: 30,
    top: hsl(h, 0.45, 0.965), mid: hsl(h, 0.42, 0.885), bottom: hsl(h, 0.38, 0.81),
    glow: '#ffffff', warm: hsl(48, 1, 0.8), warmShare: 0.32,
    blobs: [
      [0.0, -0.06, 0.36, 0.46, hsl(h + 52, 0.85, 0.78), 0.36],
      [0.66, 0.04, 0.5, 0.5, hsl(h, 0.72, 0.66), 0.5],
      [1.04, 0.5, 0.4, 0.56, hsl(h - 30, 0.72, 0.68), 0.46],
      [-0.06, 0.46, 0.3, 0.3, hsl(h + 24, 0.7, 0.74), 0.34],
      [0.14, 1.0, 0.5, 0.34, hsl(h - 8, 0.75, 0.58), 0.4],
      [0.92, 1.04, 0.42, 0.3, hsl(h + 36, 0.8, 0.72), 0.34],
    ],
  }
}
