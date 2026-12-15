import { describe, expect, it } from 'vitest'
import {
  SILK_DEFAULT_ZONE,
  SILK_IDLE_BANDS,
  SILK_RING_STRAND_COUNT,
  SILK_STRAND_COUNT,
  computeBands,
  envelopeAt,
  mixHue,
  parseHue,
  resolveZone,
  ringEnvelopeAt,
  ringYAt,
  silkGain,
  smoothBands,
  strandYAt,
} from '@common/utils/effects/silkWave'

const spectrumOf = (fn: (i: number) => number, length = 128) => {
  const data = new Uint8Array(length)
  for (let i = 0; i < length; i++) data[i] = fn(i)
  return data
}

describe('computeBands', () => {
  it('空数据回落到静止姿态', () => {
    expect(computeBands(null)).toEqual(SILK_IDLE_BANDS)
    expect(computeBands(new Uint8Array(0))).toEqual(SILK_IDLE_BANDS)
  })

  it('全零频谱输出零能量', () => {
    const bands = computeBands(spectrumOf(() => 0))
    expect(bands.bass).toBe(0)
    expect(bands.treble).toBe(0)
    expect(bands.level).toBe(0)
  })

  it('满幅频谱各频段饱和且不越界', () => {
    const bands = computeBands(spectrumOf(() => 255))
    expect(bands.bass).toBe(1)
    expect(bands.lowMid).toBe(1)
    expect(bands.mid).toBe(1)
    expect(bands.treble).toBe(1)
    expect(bands.level).toBeLessThanOrEqual(1)
  })

  it('只有低频鼓点时 bass 高、treble 为零', () => {
    const bands = computeBands(spectrumOf(i => (i < 3 ? 255 : 0)))
    expect(bands.bass).toBeGreaterThan(0.5)
    expect(bands.mid).toBe(0)
    expect(bands.treble).toBe(0)
    expect(bands.level).toBeGreaterThan(0)
  })

  it('高频明亮时 treble 响应', () => {
    const bands = computeBands(spectrumOf(i => (i >= 30 && i < 60 ? 255 : 0)))
    expect(bands.treble).toBeGreaterThan(0.5)
    expect(bands.bass).toBe(0)
  })

  it('任意数据输出都落在 0..1', () => {
    const bands = computeBands(spectrumOf(i => (i * 7919) % 256))
    for (const v of [bands.level, bands.bass, bands.lowMid, bands.mid, bands.treble]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('smoothBands', () => {
  it('无历史时直接采用目标', () => {
    const target = computeBands(spectrumOf(() => 255))
    expect(smoothBands(null, target, 16)).toEqual(target)
  })

  it('起音比释放快（同 dt 下上升更接近目标）', () => {
    const prev = { level: 0.1, bass: 0.1, lowMid: 0.1, mid: 0.1, treble: 0.1 }
    const up = { ...prev }
    const down = { ...prev }
    const high = { level: 0.9, bass: 0.9, lowMid: 0.9, mid: 0.9, treble: 0.9 }
    const afterUp = smoothBands(up, high, 16)
    const afterDown = smoothBands(down, { ...prev, level: 0.01, bass: 0.01, lowMid: 0.01, mid: 0.01, treble: 0.01 }, 16)
    expect(afterUp.level - prev.level).toBeGreaterThan(prev.level - afterDown.level)
  })

  it('结果落在 prev 与 target 之间，不产生过冲', () => {
    const prev = { level: 0.2, bass: 0.2, lowMid: 0.2, mid: 0.2, treble: 0.2 }
    const target = { level: 0.8, bass: 0.8, lowMid: 0.8, mid: 0.8, treble: 0.8 }
    const next = smoothBands(prev, target, 16)
    expect(next.level).toBeGreaterThan(prev.level)
    expect(next.level).toBeLessThan(target.level)
  })

  it('超大 dt 被钳制，不会一步到位', () => {
    const prev = { level: 0.2, bass: 0.2, lowMid: 0.2, mid: 0.2, treble: 0.2 }
    const target = { level: 1, bass: 1, lowMid: 1, mid: 1, treble: 1 }
    expect(smoothBands(prev, target, 10_000).level).toBeLessThan(1)
  })
})

describe('envelopeAt', () => {
  it('两端收敛到零', () => {
    expect(envelopeAt(0, 1.2)).toBe(0)
    expect(envelopeAt(1, 1.2)).toBe(0)
    expect(envelopeAt(0.005, 1.2)).toBeLessThan(0.05)
    expect(envelopeAt(0.995, 1.2)).toBeLessThan(0.05)
  })

  it('中部为正且峰值在中段', () => {
    let peak = 0
    let peakU = 0
    for (let i = 1; i < 100; i++) {
      const u = i / 100
      const v = envelopeAt(u, 3.4)
      expect(v).toBeGreaterThan(0)
      if (v > peak) {
        peak = v
        peakU = u
      }
    }
    expect(peak).toBeGreaterThan(0.5)
    expect(peakU).toBeGreaterThan(0.2)
    expect(peakU).toBeLessThan(0.8)
  })

  it('包络随时间漂移但保持确定性', () => {
    expect(envelopeAt(0.5, 2)).toBe(envelopeAt(0.5, 2))
    let diff = 0
    for (let i = 1; i < 20; i++) diff += Math.abs(envelopeAt(0.5, i * 0.7) - envelopeAt(0.5, 0))
    expect(diff).toBeGreaterThan(0)
  })
})

describe('strandYAt / silkGain', () => {
  const bands = { level: 0.6, bass: 0.7, lowMid: 0.5, mid: 0.4, treble: 0.3 }

  it('两端跟随包络收敛到零，中段有限且非零', () => {
    for (let s = 0; s < SILK_STRAND_COUNT; s++) {
      expect(Math.abs(strandYAt(0, s, bands, 1.1))).toBe(0)
      expect(Math.abs(strandYAt(1, s, bands, 1.1))).toBe(0)
      const mid = strandYAt(0.5, s, bands, 1.1)
      expect(Number.isFinite(mid)).toBe(true)
      expect(mid).not.toBe(0)
    }
  })

  it('不同细丝位移不同（交缠前提）', () => {
    const ys = new Array(SILK_STRAND_COUNT).fill(0).map((_, s) => strandYAt(0.42, s, bands, 2.3))
    expect(new Set(ys).size).toBe(SILK_STRAND_COUNT)
  })

  it('同一姿态可复现', () => {
    expect(strandYAt(0.3, 4, bands, 5.6)).toBe(strandYAt(0.3, 4, bands, 5.6))
  })

  it('整体响度提升波形幅度', () => {
    const quiet = { level: 0.05, bass: 0.05, lowMid: 0.05, mid: 0.05, treble: 0.05 }
    const loud = { level: 0.9, bass: 0.9, lowMid: 0.9, mid: 0.9, treble: 0.9 }
    expect(silkGain(loud)).toBeGreaterThan(silkGain(quiet))
    expect(silkGain(quiet)).toBeGreaterThanOrEqual(0.2)
    expect(silkGain(loud)).toBeLessThanOrEqual(1.3)
  })
})

describe('parseHue / mixHue', () => {
  it('解析 rgb() 与空格分隔格式', () => {
    expect(parseHue('rgb(255, 0, 0)')).toBe(0)
    expect(parseHue('rgb(0, 255, 0)')).toBe(120)
    expect(parseHue('rgb(0, 0, 255)')).toBe(240)
    const glassHue = parseHue('56 136 222')!
    expect(glassHue).toBeGreaterThan(209)
    expect(glassHue).toBeLessThan(214)
  })

  it('灰阶与坏输入返回 null', () => {
    expect(parseHue('rgb(128, 128, 128)')).toBeNull()
    expect(parseHue('rgb(255, 255, 255)')).toBeNull()
    expect(parseHue('')).toBeNull()
    expect(parseHue(null)).toBeNull()
    expect(parseHue('rgb(1, 2)')).toBeNull()
  })

  it('混合沿最短弧且 share=0 时回到基准', () => {
    expect(mixHue(212, 212, 0.22)).toBe(212)
    // 20 与 212 相差 192°，最短弧是经 0° 的 168°
    const mixed = mixHue(212, 20, 0.5)
    expect(mixed).toBeGreaterThan(180) // 朝 296° 方向走（0° 那侧），不穿过 116°
    expect(mixHue(212, 232, 0.5)).toBe(222)
    expect(mixHue(212, 232, 0)).toBe(212)
  })
})

describe('resolveZone', () => {
  it('缺省领地即全宽居中', () => {
    const z = resolveZone(null, 1000, 600)
    expect(z.px0).toBe(0)
    expect(z.px1).toBe(1000)
    expect(z.cyPx).toBeCloseTo(600 * SILK_DEFAULT_ZONE.cy, 5)
    expect(z.spanPx).toBeCloseTo(600 * SILK_DEFAULT_ZONE.span, 5)
  })

  it('封地比例换算为像素', () => {
    const z = resolveZone({ x0: 0.05, x1: 0.45, cy: 0.4, span: 0.1 }, 1000, 600)
    expect(z.px0).toBeCloseTo(50, 5)
    expect(z.px1).toBeCloseTo(450, 5)
    expect(z.cyPx).toBeCloseTo(240, 5)
    expect(z.spanPx).toBeCloseTo(60, 5)
  })

  it('x0/x1 反转时自动交换，宽度不足时钳到最小 15%', () => {
    const swapped = resolveZone({ x0: 0.5, x1: 0.1, cy: 0.5, span: 0.1 }, 1000, 600)
    expect(swapped.px0).toBeLessThan(swapped.px1)
    expect(swapped.px1 - swapped.px0).toBeGreaterThanOrEqual(1000 * 0.15 - 0.001)
  })

  it('半幅不超过领地宽的 38% 与高度 32%', () => {
    const capped = resolveZone({ x0: 0.2, x1: 0.5, cy: 0.5, span: 0.9 }, 1000, 1000)
    expect(capped.spanPx).toBeLessThanOrEqual(300 * 0.38 + 0.001)
    const cappedByHeight = resolveZone({ x0: 0, x1: 1, cy: 0.5, span: 0.5 }, 1000, 1000)
    expect(cappedByHeight.spanPx).toBeLessThanOrEqual(320)
  })
})

describe('ringEnvelopeAt / ringWaveAt', () => {
  const bands = { level: 0.6, bass: 0.7, lowMid: 0.5, mid: 0.4, treble: 0.3 }

  it('环形包络处处连续：u=0 与 u=1 取值一致且为正', () => {
    expect(ringEnvelopeAt(0, 2.2)).toBeCloseTo(ringEnvelopeAt(1, 2.2), 10)
    expect(ringEnvelopeAt(0, 2.2)).toBeGreaterThan(0)
    for (let i = 0; i < 40; i++) {
      expect(ringEnvelopeAt(i / 40, 3.1)).toBeGreaterThan(0)
    }
  })

  it('环形细丝首尾无缝闭合（整数波数）', () => {
    for (let s = 0; s < SILK_RING_STRAND_COUNT; s++) {
      // 同一 time 下 u=0 与 u=1 的波形与包络都必须一致
      expect(ringYAt(0, s, bands, 4.4)).toBeCloseTo(ringYAt(1, s, bands, 4.4), 10)
    }
  })

  it('环形细丝随时间漂移但确定性可复现', () => {
    expect(ringYAt(0.37, 3, bands, 5.5)).toBe(ringYAt(0.37, 3, bands, 5.5))
    let diff = 0
    for (let i = 1; i < 12; i++) diff += Math.abs(ringYAt(0.6, 2, bands, i * 0.9) - ringYAt(0.6, 2, bands, 0))
    expect(diff).toBeGreaterThan(0)
  })

})
