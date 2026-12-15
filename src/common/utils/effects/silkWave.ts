// 丝绸声波引擎（Siri 风格波形）—— 主窗口与桌面歌词窗口共用。
// 纯函数部分（频段提取、平滑、包络、strand 采样）不依赖 DOM / Vue / Electron，可单测；
// painter 只依赖调用方传入的 CanvasRenderingContext2D，不触碰任何全局 DOM API。

export interface SilkBands {
  /** 全频段综合能量 0..~1 */
  level: number
  /** 低频（~0-520Hz） */
  bass: number
  /** 中低频（~520-1.2kHz） */
  lowMid: number
  /** 中频（~1.2-3.8kHz） */
  mid: number
  /** 高频（~3.8-10kHz） */
  treble: number
}

/** 静止姿态：暂停淡出后、静态降级帧使用 */
export const SILK_IDLE_BANDS: SilkBands = {
  level: 0.14,
  bass: 0.18,
  lowMid: 0.1,
  mid: 0.07,
  treble: 0.05,
}

/** 波束里的细丝数量 */
export const SILK_STRAND_COUNT = 24

const TWO_PI = Math.PI * 2
const BAND_KEYS = ['bass', 'lowMid', 'mid', 'treble'] as const

const clamp = (v: number, min: number, max: number) => {
  return v < min ? min : v > max ? max : v
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

const gauss = (u: number, center: number, width: number) => {
  const d = (u - center) / width
  return Math.exp(-0.5 * d * d)
}

// ---------------------------------------------------------------- 频段提取

const BAND_RANGES: Array<[number, number]> = [
  [0, 0.024], // bass   0 ~ 520Hz（128 bin @ 44.1kHz）
  [0.024, 0.056], // lowMid 520 ~ 1.2kHz
  [0.056, 0.17], // mid    1.2 ~ 3.8kHz
  [0.17, 0.44], // treble 3.8 ~ 10kHz
]

const bandGain = [2.1, 1.8, 1.9, 2.2]

const readBand = (data: Uint8Array, from: number, to: number, gain: number) => {
  const start = Math.max(0, Math.floor(from * data.length))
  const end = Math.min(data.length, Math.max(start + 1, Math.ceil(to * data.length)))
  let sum = 0
  for (let i = start; i < end; i++) sum += data[i] ?? 0
  const v = sum / (end - start) / 255
  // 字节数据是对数刻度，平方窗压低本底、再按频段补偿
  return clamp(v * v * gain, 0, 1)
}

/** AnalyserNode 的 getByteFrequencyData 输出 → 感知频段能量 */
export const computeBands = (data: Uint8Array | null | undefined): SilkBands => {
  if (!data || data.length === 0) return { ...SILK_IDLE_BANDS }
  const bass = readBand(data, BAND_RANGES[0]![0], BAND_RANGES[0]![1], bandGain[0]!)
  const lowMid = readBand(data, BAND_RANGES[1]![0], BAND_RANGES[1]![1], bandGain[1]!)
  const mid = readBand(data, BAND_RANGES[2]![0], BAND_RANGES[2]![1], bandGain[2]!)
  const treble = readBand(data, BAND_RANGES[3]![0], BAND_RANGES[3]![1], bandGain[3]!)
  return {
    level: clamp(bass * 0.5 + lowMid * 0.2 + mid * 0.18 + treble * 0.12, 0, 1),
    bass,
    lowMid,
    mid,
    treble,
  }
}

// ---------------------------------------------------------------- 帧间平滑

const attackCoef = (dt: number) => 1 - Math.exp(-dt / 70)
const releaseCoef = (dt: number) => 1 - Math.exp(-dt / 420)

const smoothField = (prev: number, target: number, dt: number) => {
  const k = target > prev ? attackCoef(dt) : releaseCoef(dt)
  return prev + (target - prev) * k
}

/** 快起慢落：鼓点立刻抬起，之后缓缓回落（dt 毫秒，帧率无关） */
export const smoothBands = (prev: SilkBands | null, target: SilkBands, dt: number): SilkBands => {
  const step = clamp(dt, 0, 80)
  if (!prev) return { ...target }
  return {
    level: smoothField(prev.level, target.level, step),
    bass: smoothField(prev.bass, target.bass, step),
    lowMid: smoothField(prev.lowMid, target.lowMid, step),
    mid: smoothField(prev.mid, target.mid, step),
    treble: smoothField(prev.treble, target.treble, step),
  }
}

// ---------------------------------------------------------------- 波形数学

/** 纵向总增益：静音时保持 0.24 的呼吸底幅 */
export const silkGain = (bands: SilkBands) => {
  return clamp(0.24 + 1.15 * bands.level + 0.15 * bands.bass, 0.24, 1.3)
}

/** 束包络：三个缓慢漂移的高峰 + 两端收敛，最大值 ≈ 1 */
export const envelopeAt = (u: number, time: number) => {
  const c1 = 0.24 + 0.05 * Math.sin(time * TWO_PI / 17 + 1.3)
  const c2 = 0.5 + 0.07 * Math.sin(time * TWO_PI / 11 + 4.2)
  const c3 = 0.77 + 0.05 * Math.sin(time * TWO_PI / 23 + 2.1)
  const w1 = 0.115 * (1 + 0.12 * Math.sin(time * TWO_PI / 13 + 0.7))
  const w2 = 0.15 * (1 + 0.1 * Math.sin(time * TWO_PI / 19 + 3.3))
  const w3 = 0.105 * (1 + 0.14 * Math.sin(time * TWO_PI / 29 + 5.0))
  const e = 0.5 * gauss(u, c1, w1) + 0.96 * gauss(u, c2, w2) + 0.44 * gauss(u, c3, w3)
  // 两端收敛到点
  return e * smoothstep(0, 0.05, u) * (1 - smoothstep(0.95, 1, u))
}

/** 每根细丝挂一段频谱：相邻丝随音乐的不同部分起伏，产生交缠感 */
export const strandAmplitude = (strand: number, bands: SilkBands) => {
  const m = bands[BAND_KEYS[strand % 4]!]
  return 0.55 + 0.65 * m
}

/** 单根细丝的波形成分（不含包络），含散开与端部渐弱 */
export const strandWaveAt = (u: number, strand: number, bands: SilkBands, time: number) => {
  const k = strand - (SILK_STRAND_COUNT - 1) * 0.5
  const f = 0.95 * (1 + k * 0.04)
  const sp = 0.42 + 0.12 * (strand % 3)
  const p0 = k * 0.55 + strand * 0.22
  // 高频让束散开、低频收拢
  const spread = k * 0.03 * (0.4 + 0.8 * bands.treble)
  const w =
    Math.sin(u * TWO_PI * f + time * sp * 1.9 + p0) * 0.62 +
    Math.sin(u * TWO_PI * f * 2.31 - time * sp * 1.15 + p0 * 1.9) * 0.24 +
    Math.sin(u * TWO_PI * f * 0.47 + time * sp * 0.73 - p0 * 0.6) * 0.16
  const taper = 0.62 + 0.38 * Math.sin(Math.PI * (strand + 1) / (SILK_STRAND_COUNT + 1))
  return (spread + w) * taper * strandAmplitude(strand, bands) * silkGain(bands)
}

/** 单根细丝在 u（0..1 横向）处的纵向位移，单位为半幅（-1..1） */
export const strandYAt = (u: number, strand: number, bands: SilkBands, time: number) => {
  return envelopeAt(u, time) * strandWaveAt(u, strand, bands, time)
}

// ---------------------------------------------------------------- 环形波形（黑胶声浪光环）

/** 环绕声浪的细丝数量 */
export const SILK_RING_STRAND_COUNT = 14
/** 绕环高斯：距离按环周取最短弧，保证 u=0 与 u=1 处连续 */
const gaussWrap = (u: number, center: number, width: number) => {
  let d = Math.abs(u - center)
  if (d > 0.5) d = 1 - d
  const dd = d / width
  return Math.exp(-0.5 * dd * dd)
}

/** 环形束包络：0.35 的全环保底 + 三个绕环漂移的声浪瓣——360° 不断带，峰谷只改幅度 */
export const ringEnvelopeAt = (u: number, time: number) => {
  const c1 = 0.2 + 0.06 * Math.sin(time * TWO_PI / 17 + 1.3)
  const c2 = 0.5 + 0.08 * Math.sin(time * TWO_PI / 11 + 4.2)
  const c3 = 0.8 + 0.06 * Math.sin(time * TWO_PI / 23 + 2.1)
  const w1 = 0.16 * (1 + 0.12 * Math.sin(time * TWO_PI / 13 + 0.7))
  const w2 = 0.2 * (1 + 0.1 * Math.sin(time * TWO_PI / 19 + 3.3))
  const w3 = 0.15 * (1 + 0.14 * Math.sin(time * TWO_PI / 29 + 5.0))
  return (0.35 + 0.5 * gaussWrap(u, c1, w1) + 0.85 * gaussWrap(u, c2, w2) + 0.45 * gaussWrap(u, c3, w3)) / 1.7
}

/**
 * 环形细丝的波形成分（不含包络）。所有角频率取整数倍——u=0 与 u=1 重合处相位相同，
 * 首尾无缝闭合；散开量与 u 无关，同样闭合。
 */
export const ringWaveAt = (u: number, strand: number, bands: SilkBands, time: number) => {
  const k = strand - (SILK_RING_STRAND_COUNT - 1) * 0.5
  const f = Math.max(2, Math.round(3.2 * (1 + k * 0.04)))
  const sp = 0.42 + 0.12 * (strand % 3)
  const p0 = k * 0.7 + strand * 0.31
  // 高频让束沿径向散开、低频收拢
  const spread = k * 0.045 * (0.4 + 0.8 * bands.treble)
  const w =
    Math.sin(u * TWO_PI * f + time * sp * 1.9 + p0) * 0.62 +
    Math.sin(u * TWO_PI * f * 2 - time * sp * 1.15 + p0 * 1.9) * 0.24 +
    Math.sin(u * TWO_PI * f * 3 + time * sp * 0.73 - p0 * 0.6) * 0.16
  const taper = 0.62 + 0.38 * Math.sin(Math.PI * (strand + 1) / (SILK_RING_STRAND_COUNT + 1))
  return (spread + w) * taper * strandAmplitude(strand, bands) * silkGain(bands)
}

/** 单根环形细丝在 u（0..1 绕环角度，12 点起顺时针）处的径向位移，单位为环带半幅 */
export const ringYAt = (u: number, strand: number, bands: SilkBands, time: number) => {
  return ringEnvelopeAt(u, time) * ringWaveAt(u, strand, bands, time)
}

// ---------------------------------------------------------------- 主题色相

/** 从主题主色字符串（rgb()/rgba()/空格分隔三通道）解析 HSL 色相；灰阶或解析失败返回 null */
export const parseHue = (value: string | null | undefined): number | null => {
  if (!value) return null
  const nums = value.match(/-?\d+(?:\.\d+)?/g)
  if (!nums || nums.length < 3) return null
  const r = Number(nums[0]) / 255
  const g = Number(nums[1]) / 255
  const b = Number(nums[2]) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return null
  let h: number
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return (((h * 60) % 360) + 360) % 360
}

/** 沿色轮最短弧混合：以 base 为主体，向 tint 偏移 share 比例 */
export const mixHue = (base: number, tint: number, share: number) => {
  const delta = ((((tint - base) % 360) + 540) % 360) - 180
  return ((((base + delta * share) % 360) + 360) % 360)
}

// ---------------------------------------------------------------- 绘制

export interface SilkSurface {
  ctx: CanvasRenderingContext2D
  /** 逻辑宽高（CSS px），DPR 变换由调用方通过 ctx.setTransform 预先应用 */
  width: number
  height: number
  /** 波束领地；缺省即全宽居中。与 ring 互斥，ring 优先 */
  zone?: SilkZone
  /** 环形模式（黑胶声浪光环）：圆心与半径，均为相对画布宽/高的 0..1 */
  ring?: SilkRingSpec
}

/** 环形模式规格 */
export interface SilkRingSpec {
  cx: number
  cy: number
  /** 唱片半径，相对画布高的 0..1 */
  radius: number
}

/** 波束领地（相对画布 0..1）：动效装饰不进文本阅读区——锚定封面，或沉底做声浪带 */
export interface SilkZone {
  x0: number
  x1: number
  /** 垂直中心 */
  cy: number
  /** 半幅（占画布高的比例） */
  span: number
}

export const SILK_DEFAULT_ZONE: SilkZone = { x0: 0, x1: 1, cy: 0.52, span: 0.21 }

export interface SilkZonePx {
  px0: number
  px1: number
  cyPx: number
  spanPx: number
}

/** 领地换算为像素并钳制：宽度至少占画布 15%，半幅不超过高度 32% 或领地宽的 38% */
export const resolveZone = (zone: SilkZone | null | undefined, width: number, height: number): SilkZonePx => {
  const z = zone ?? SILK_DEFAULT_ZONE
  const x0 = clamp(Math.min(z.x0, z.x1), 0, 0.98)
  const x1 = clamp(Math.max(z.x0, z.x1), x0 + 0.15, 1)
  const cyPx = clamp(z.cy, 0.08, 0.92) * height
  const spanPx = clamp(z.span, 0.04, 0.32) * height
  return {
    px0: x0 * width,
    px1: x1 * width,
    cyPx,
    spanPx: Math.min(spanPx, (x1 - x0) * width * 0.38),
  }
}

const hueShift = (hue: number, shift: number) => {
  return (((hue + shift) % 360) + 360) % 360
}

interface SilkCache {
  key: string
  gradients: CanvasGradient[]
}

/**
 * 环形渐变（conic，12 点起顺时针）：青 → 亮白芯 → 紫 → 粉 → 回青无缝绕环；
 * s%3 取不同起点让相邻细丝色相微错开。
 */
const buildRingGradients = (ctx: CanvasRenderingContext2D, cx: number, cy: number, hue: number) => {
  const stops: Array<Array<[number, number, number, number, number]>> = [
    [
      [0, -26, 92, 58, 0.5],
      [0.26, 10, 62, 76, 0.85],
      [0.52, 44, 80, 64, 0.8],
      [0.78, 72, 82, 62, 0.7],
      [1, -26, 92, 58, 0.5],
    ],
    [
      [0, -34, 88, 58, 0.42],
      [0.3, 4, 56, 78, 0.8],
      [0.56, 50, 82, 62, 0.72],
      [0.82, 84, 80, 60, 0.62],
      [1, -34, 88, 58, 0.42],
    ],
    [
      [0, -18, 94, 60, 0.55],
      [0.24, 14, 66, 74, 0.88],
      [0.5, 40, 78, 66, 0.76],
      [0.76, 66, 84, 64, 0.68],
      [1, -18, 94, 60, 0.55],
    ],
  ]
  return stops.map(group => {
    const g = ctx.createConicGradient(-Math.PI / 2, cx, cy)
    for (const [pos, dh, s, l, a] of group) {
      g.addColorStop(pos, `hsla(${hueShift(hue, dh)}, ${s}%, ${l}%, ${a})`)
    }
    return g
  })
}

/**
 * 三条横向渐变（左蓝 → 中间亮芯 → 右紫红），蓝主题下即 Siri 质感；
 * s%3 取不同变体让相邻细丝色相微错开。
 */
const buildGradients = (ctx: CanvasRenderingContext2D, px0: number, px1: number, hue: number) => {
  const stops: Array<Array<[number, number, number, number, number]>> = [
    [
      [0, -26, 92, 58, 0],
      [0.1, -20, 90, 56, 0.5],
      [0.42, 12, 60, 76, 0.85],
      [0.72, 46, 80, 64, 0.8],
      [1, 80, 84, 62, 0],
    ],
    [
      [0, -32, 88, 56, 0],
      [0.12, -14, 86, 60, 0.42],
      [0.46, 6, 52, 80, 0.8],
      [0.78, 52, 82, 62, 0.72],
      [1, 88, 80, 60, 0],
    ],
    [
      [0, -18, 94, 60, 0],
      [0.08, -24, 92, 54, 0.55],
      [0.4, 16, 64, 74, 0.88],
      [0.74, 42, 78, 66, 0.76],
      [1, 76, 82, 64, 0],
    ],
  ]
  return stops.map(group => {
    const g = ctx.createLinearGradient(px0, 0, px1, 0)
    for (const [pos, dh, s, l, a] of group) {
      g.addColorStop(pos, `hsla(${hueShift(hue, dh)}, ${s}%, ${l}%, ${a})`)
    }
    return g
  })
}

/** 丝绸波绘制器：无状态副作用只发生在传入的 ctx 上，可随尺寸/色相重建缓存 */
export const createSilkPainter = () => {
  let cache: SilkCache | null = null
  let hue = 212
  let dim = 1
  // 采样缓冲复用，避免每帧分配
  let envs: Float32Array = new Float32Array(0)
  let topYs: Float32Array = new Float32Array(0)
  let botYs: Float32Array = new Float32Array(0)
  let strandBufs: Float32Array[] = []

  const setHue = (value: number | undefined | null) => {
    if (value == null || !Number.isFinite(value)) return
    hue = clamp(value, 0, 360)
  }

  /** 光量系数：暗底 1，浅底压低让波成为氛围点缀而不抢内容 */
  const setDim = (value: number | undefined | null) => {
    if (value == null || !Number.isFinite(value)) return
    dim = clamp(value, 0.15, 1)
  }

  const ensureCache = (ctx: CanvasRenderingContext2D, zonePx: SilkZonePx) => {
    const key = `${Math.round(zonePx.px0)}|${Math.round(zonePx.px1)}|${Math.round(hue)}`
    if (!cache || cache.key !== key) {
      cache = { key, gradients: buildGradients(ctx, zonePx.px0, zonePx.px1, hue) }
    }
  }

  let ringCache: SilkCache | null = null
  const ensureRingCache = (ctx: CanvasRenderingContext2D, cx: number, cy: number) => {
    const key = `${Math.round(cx)}|${Math.round(cy)}|${Math.round(hue)}`
    if (!ringCache || ringCache.key !== key) {
      ringCache = { key, gradients: buildRingGradients(ctx, cx, cy, hue) }
    }
  }

  /** 环形声浪：环绕唱片的光环——环绕丝绸声浪带 + 低频柔光环 */
  const renderRing = (ctx: CanvasRenderingContext2D, width: number, height: number, ring: SilkRingSpec, bands: SilkBands, time: number) => {
    const cx = ring.cx * width
    const cy = ring.cy * height
    const r = Math.max(16, ring.radius * height)
    const span = Math.min(r * 0.26, height * 0.12)
    const samples = clamp(Math.round(r * 1.4), 96, 320)
    if (envs.length !== samples || strandBufs.length !== SILK_RING_STRAND_COUNT) {
      envs = new Float32Array(samples)
      topYs = new Float32Array(samples)
      botYs = new Float32Array(samples)
      strandBufs = Array.from({ length: SILK_RING_STRAND_COUNT }, () => new Float32Array(samples))
    }

    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    // 低频柔光环：贴着盘沿呼吸的一片环状光
    const glowAlpha = (0.05 + bands.bass * 0.1) * dim
    const glow = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 1.7)
    glow.addColorStop(0, 'hsla(0, 0%, 0%, 0)')
    glow.addColorStop(0.32, `hsla(${hueShift(hue, 10)}, 85%, 62%, ${glowAlpha})`)
    glow.addColorStop(1, 'hsla(0, 0%, 0%, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, width, height)

    const brightness = (0.8 + 0.35 * bands.level) * dim
    ensureRingCache(ctx, cx, cy)
    const gradients = ringCache!.gradients

    // 第一遍：角度包络预计算，各丝径向位移入缓冲，累计环带内外沿
    for (let i = 0; i < samples; i++) {
      envs[i] = ringEnvelopeAt(i / samples, time) * silkGain(bands)
      topYs[i] = -Infinity
      botYs[i] = Infinity
    }
    for (let strand = 0; strand < SILK_RING_STRAND_COUNT; strand++) {
      const buf = strandBufs[strand]!
      for (let i = 0; i < samples; i++) {
        const y = envs[i]! * ringWaveAt(i / samples, strand, bands, time)
        buf[i] = y
        if (y > topYs[i]!) topYs[i] = y
        if (y < botYs[i]!) botYs[i] = y
      }
    }
    const pt = (i: number, disp: number, radiusBase: number) => {
      const a = -Math.PI / 2 + (i / samples) * TWO_PI
      const rr = radiusBase + disp * span
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as const
    }

    // 环带体：丝束内外沿之间的模糊填充，把细丝融成一片环绕的发光绸面
    ctx.globalAlpha = (0.34 + 0.2 * bands.level) * dim
    ctx.filter = `blur(${Math.max(3, Math.round(span * 0.18))}px)`
    ctx.fillStyle = gradients[1]!
    ctx.beginPath()
    for (let i = 0; i <= samples; i++) {
      const j = i % samples
      const [x, y] = pt(j, topYs[j]! * 0.92, r)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    for (let i = samples; i >= 0; i--) {
      const j = i % samples
      const [x, y] = pt(j, botYs[j]! * 0.92, r)
      ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fill()
    ctx.filter = 'none'

    // 第二遍：环绕细丝（闭合路径）
    for (let strand = 0; strand < SILK_RING_STRAND_COUNT; strand++) {
      const buf = strandBufs[strand]!
      const grad = gradients[strand % gradients.length]!
      const centerBias = Math.sin(Math.PI * (strand + 1) / (SILK_RING_STRAND_COUNT + 1))
      const strandAlpha = (0.14 + 0.44 * centerBias) * brightness

      const stroke = (lineWidth: number, alpha: number) => {
        ctx.globalAlpha = alpha
        ctx.lineWidth = lineWidth
        ctx.beginPath()
        for (let i = 0; i <= samples; i++) {
          const j = i % samples
          const [x, y] = pt(j, buf[j]!, r)
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.closePath()
        ctx.strokeStyle = grad
        ctx.stroke()
      }

      stroke(10, strandAlpha * 0.13) // 光晕
      stroke(4.5, strandAlpha * 0.26) // 过渡
      stroke(1.5, strandAlpha) // 芯线
    }

    ctx.restore()
  }

  const render = (surface: SilkSurface, bands: SilkBands, time: number) => {
    const { ctx, width, height } = surface
    if (width < 8 || height < 8) return
    if (surface.ring) {
      renderRing(ctx, width, height, surface.ring, bands, time)
      return
    }
    const zone = resolveZone(surface.zone, width, height)
    ensureCache(ctx, zone)

    const span = zone.spanPx
    const cy = zone.cyPx
    const zoneWidth = zone.px1 - zone.px0
    const samples = clamp(Math.round(zoneWidth / 5), 48, 224)
    if (envs.length !== samples || strandBufs.length !== SILK_STRAND_COUNT) {
      envs = new Float32Array(samples)
      topYs = new Float32Array(samples)
      botYs = new Float32Array(samples)
      strandBufs = Array.from({ length: SILK_STRAND_COUNT }, () => new Float32Array(samples))
    }
    const step = zoneWidth / (samples - 1)

    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    // 环境光晕：随低频呼吸的一片柔光，收在领地内
    const glowAlpha = (0.05 + bands.bass * 0.1) * dim
    const zoneCx = (zone.px0 + zone.px1) / 2
    const glow = ctx.createRadialGradient(zoneCx, cy, 0, zoneCx, cy, zoneWidth * 0.62)
    glow.addColorStop(0, `hsla(${hueShift(hue, 10)}, 85%, 62%, ${glowAlpha})`)
    glow.addColorStop(1, 'hsla(0, 0%, 0%, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, width, height)

    const brightness = (0.8 + 0.35 * bands.level) * dim
    const gradients = cache!.gradients

    // 第一遍：包络按采样预计算，各丝位移入缓冲，同时累积丝束上下沿
    for (let i = 0; i < samples; i++) {
      envs[i] = envelopeAt(i / (samples - 1), time) * silkGain(bands)
      topYs[i] = -Infinity
      botYs[i] = Infinity
    }
    for (let strand = 0; strand < SILK_STRAND_COUNT; strand++) {
      const buf = strandBufs[strand]!
      for (let i = 0; i < samples; i++) {
        const y = envs[i]! * strandWaveAt(i / (samples - 1), strand, bands, time)
        buf[i] = y
        if (y > topYs[i]!) topYs[i] = y
        if (y < botYs[i]!) botYs[i] = y
      }
    }

    // 绸带体：丝束上下沿之间的模糊填充垫在丝下，把细丝融成一片发光绸面
    const bodyGrad = ctx.createLinearGradient(zone.px0, 0, zone.px1, 0)
    for (const [pos, dh, s, l, a] of [
      [0, -26, 90, 60, 0],
      [0.12, -18, 85, 62, 0.42],
      [0.5, 8, 55, 78, 0.55],
      [0.85, 55, 80, 64, 0.42],
      [1, 82, 80, 62, 0],
    ] as Array<[number, number, number, number, number]>) {
      bodyGrad.addColorStop(pos, `hsla(${hueShift(hue, dh)}, ${s}%, ${l}%, ${a})`)
    }
    ctx.globalAlpha = (0.3 + 0.18 * bands.level) * dim
    ctx.filter = `blur(${Math.max(4, Math.round(span * 0.16))}px)`
    ctx.fillStyle = bodyGrad
    ctx.beginPath()
    for (let i = 0; i < samples; i++) {
      const y = cy + topYs[i]! * span * 0.92
      if (i === 0) ctx.moveTo(zone.px0, y)
      else ctx.lineTo(zone.px0 + i * step, y)
    }
    for (let i = samples - 1; i >= 0; i--) {
      ctx.lineTo(zone.px0 + i * step, cy + botYs[i]! * span * 0.92)
    }
    ctx.closePath()
    ctx.fill()
    ctx.filter = 'none'

    // 第二遍：细丝（丝在体上，保持清晰锐利）
    for (let strand = 0; strand < SILK_STRAND_COUNT; strand++) {
      const buf = strandBufs[strand]!
      const grad = gradients[strand % gradients.length]!
      const centerBias = Math.sin(Math.PI * (strand + 1) / (SILK_STRAND_COUNT + 1))
      const strandAlpha = (0.16 + 0.5 * centerBias) * brightness

      const stroke = (lineWidth: number, alpha: number, mirror: boolean) => {
        ctx.globalAlpha = alpha
        ctx.lineWidth = lineWidth
        ctx.beginPath()
        for (let i = 0; i < samples; i++) {
          // 倒影：以中心线为轴压缩到下侧 30%
          const y = mirror ? cy - buf[i]! * span * 0.3 : cy + buf[i]! * span
          const px = zone.px0 + i * step
          if (i === 0) ctx.moveTo(px, y)
          else ctx.lineTo(px, y)
        }
        ctx.strokeStyle = grad
        ctx.stroke()
      }

      stroke(10, strandAlpha * 0.14, false) // 光晕
      stroke(4.5, strandAlpha * 0.26, false) // 过渡
      stroke(1.5, strandAlpha, false) // 芯线
      stroke(1.1, strandAlpha * 0.1, true) // 倒影
    }

    ctx.restore()
  }

  return { render, setHue, setDim }
}
