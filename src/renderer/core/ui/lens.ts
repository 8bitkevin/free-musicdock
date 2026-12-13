/*
 * Free MusicDock · 透镜折射。
 * 玻璃边缘的真实折射由 SVG 位移滤镜完成：每个玻璃元素按自身尺寸与圆角生成一张位移贴图，
 * 贴图在边缘处指向内侧——边缘显示的是玻璃内部被拉向边缘的背景，中心保持不动。
 * 这与 bilalgursen/liquid-glass 引擎 `bend = -bendDir * refract` 的采样方向一致，
 * 也保证采样永远落在元素自己的范围内（backdrop-filter 拿不到元素以外的像素）。
 *
 * 滤镜链：磨砂(先模糊再折射) 叠在 清晰折射带 之上。位移贴图的 B 通道是倒角蒙版
 * （边缘 1、倒角内缘 0），它把磨砂限制在中心——边缘是一圈清晰的"厚玻璃倒角"，中心是磨砂面。
 */
import type { Directive } from 'vue'

export interface LensOptions {
  /** 折射带宽度（px） */
  bevel?: number
  /** 中心磨砂半径（px） */
  blur?: number
  /** 边缘色散强度（0–0.3），红蓝通道沿法线错开采样 */
  dispersion?: number
}

const SVG_NS = 'http://www.w3.org/2000/svg'
/** feDisplacementMap 的 scale；贴图可编码的最大位移 = SCALE / 2 px */
const SCALE = 64

let host: SVGSVGElement | null = null
let seq = 0

const ensureHost = () => {
  if (host?.isConnected) return host
  host = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('focusable', 'false')
  host.classList.add('fmd-lens-defs')
  document.body.appendChild(host)
  return host
}

const node = (tag: string, attrs: Record<string, string | number>) => {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value))
  return el
}

/** 位移贴图：R/G = 向内法线 × 折射剖面，B = 倒角蒙版，A = 1 */
const buildMap = (w: number, h: number, radius: number, bevel: number) => {
  const texel = Math.max(Math.min(bevel / 6, 4), 1.5, Math.sqrt((w * h) / 320000))
  const cols = Math.max(2, Math.ceil(w / texel))
  const rows = Math.max(2, Math.ceil(h / texel))
  const canvas = document.createElement('canvas')
  canvas.width = cols
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const image = ctx.createImageData(cols, rows)
  const data = image.data
  const hx = w / 2
  const hy = h / 2
  const r = Math.max(0, Math.min(radius, hx, hy))
  const limit = SCALE * 0.46
  for (let j = 0; j < rows; j++) {
    const py = ((j + 0.5) / rows) * h - hy
    for (let i = 0; i < cols; i++) {
      const px = ((i + 0.5) / cols) * w - hx
      // 圆角矩形 SDF：qx/qy 是到"内缩 r 的矩形"的距离
      const qx = Math.abs(px) - (hx - r)
      const qy = Math.abs(py) - (hy - r)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      // 距边缘向内的距离，≥0 表示在玻璃内
      const dist = r - (Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0))
      // 外法线：拐角处沿弧线转向，直边处指向外侧
      let nx = 0
      let ny = 0
      if (ox > 0 && oy > 0) {
        const len = Math.hypot(ox, oy) || 1
        nx = (ox / len) * Math.sign(px)
        ny = (oy / len) * Math.sign(py)
      } else if (qx > qy) {
        nx = Math.sign(px)
      } else {
        ny = Math.sign(py)
      }
      const t = Math.min(Math.max(dist / bevel, 0), 1)
      const s = 1 - t
      // 边缘处最强、向内平滑归零（smoothstep 剖面）
      const bend = Math.min(s * s * (3 - 2 * s) * (bevel * 0.78), limit)
      // 倒角蒙版占倒角外侧 3/4，向内平滑过渡到磨砂
      const e = Math.min(s / 0.75, 1)
      const k = (j * cols + i) * 4
      data[k] = Math.round((0.5 - nx * bend / SCALE) * 255)
      data[k + 1] = Math.round((0.5 - ny * bend / SCALE) * 255)
      data[k + 2] = Math.round(e * e * (3 - 2 * e) * 255)
      data[k + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

const readRadius = (el: HTMLElement, w: number, h: number) => {
  const value = getComputedStyle(el).borderTopLeftRadius.split(' ')[0] ?? '0px'
  const n = Number.parseFloat(value)
  if (Number.isNaN(n)) return 0
  return value.endsWith('%') ? (n / 100) * Math.min(w, h) : n
}

const KEEP = {
  r: '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0',
  g: '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0',
  b: '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0',
}

/** 把贴图的 B 通道（倒角蒙版）搬进 alpha，得到一张只盖住倒角的蒙版 */
const BEVEL_MASK = '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0'

/** 清晰折射带：可选色散，红蓝通道以不同强度折射后按通道合并 */
const appendSharp = (filter: SVGFilterElement, scale: number, dispersion: number, result: string) => {
  const displace = (name: string, s: number) => node('feDisplacementMap', {
    in: 'SourceGraphic', in2: 'map', scale: s, xChannelSelector: 'R', yChannelSelector: 'G', result: name,
  })
  if (dispersion <= 0) {
    filter.append(displace(result, scale))
    return
  }
  filter.append(displace('lensR', scale * (1 + dispersion)), displace('lensG', scale), displace('lensB', scale * (1 - dispersion)))
  const channels = ['r', 'g', 'b'] as const
  channels.forEach(ch => filter.append(node('feColorMatrix', { in: `lens${ch.toUpperCase()}`, type: 'matrix', values: KEEP[ch], result: `lens${ch}` })))
  filter.append(
    node('feComposite', { in: 'lensr', in2: 'lensg', operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result: 'lensRG' }),
    node('feComposite', { in: 'lensRG', in2: 'lensb', operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result }),
  )
}

/**
 * 给元素挂上透镜：写入 `--fmd-lens`（backdrop-filter 的 url(#id) 部分），尺寸或圆角变化时重建贴图。
 * 不挂透镜的玻璃仍然成立——CSS 里回退为普通模糊。
 * @returns 卸载函数
 */
export const mountLens = (el: HTMLElement, options: LensOptions = {}) => {
  const { bevel = 16, blur = 16, dispersion = 0 } = options
  const id = `fmd-lens-${++seq}`
  const filter = node('filter', {
    id,
    filterUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  }) as SVGFilterElement
  ensureHost().appendChild(filter)
  let frame = 0
  let built = ''

  const rebuild = () => {
    frame = 0
    const w = el.offsetWidth
    const h = el.offsetHeight
    if (!w || !h) return
    const radius = readRadius(el, w, h)
    const key = `${w}x${h}x${radius}`
    if (key == built) return
    built = key
    const map = buildMap(w, h, radius, bevel)
    if (!map) return
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    filter.setAttribute('width', String(w))
    filter.setAttribute('height', String(h))
    filter.replaceChildren(
      node('feImage', { href: map, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' }),
      node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: blur, result: 'soft' }),
      node('feDisplacementMap', { in: 'soft', in2: 'map', scale: SCALE, xChannelSelector: 'R', yChannelSelector: 'G', result: 'frost' }),
      node('feColorMatrix', { in: 'map', type: 'matrix', values: BEVEL_MASK, result: 'bevel' }),
      node('feComposite', { in: 'frost', in2: 'bevel', operator: 'out', result: 'frostCore' }),
    )
    appendSharp(filter, SCALE, dispersion, 'sharp')
    filter.append(node('feComposite', { in: 'frostCore', in2: 'sharp', operator: 'over' }))
    el.style.setProperty('--fmd-lens', `url(#${id})`)
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(rebuild)
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(el)
  schedule()
  return () => {
    observer.disconnect()
    window.cancelAnimationFrame(frame)
    filter.remove()
    el.style.removeProperty('--fmd-lens')
  }
}

const cleanups = new WeakMap<HTMLElement, () => void>()

/** `v-lens`：传 `{ bevel, blur, dispersion }`；传 `false` 表示该元素不挂透镜 */
export const lensDirective: Directive<HTMLElement, LensOptions | false | undefined> = {
  mounted: (el, binding) => {
    if (binding.value === false) return
    cleanups.set(el, mountLens(el, binding.value || undefined))
  },
  unmounted: el => {
    cleanups.get(el)?.()
    cleanups.delete(el)
  },
}

/**
 * 指针追随光：一个全局监听，把指针在玻璃内的位置写成百分比。
 * 位置属性注册为可过渡，镜圈高光因此是"滑"向指针而不是跳过去，无需逐帧 JS。
 */
export const initGlassPointer = () => {
  const onMove = (event: PointerEvent) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const glass = target.closest<HTMLElement>('.fmd-glass')
    if (!glass) return
    const rect = glass.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    glass.style.setProperty('--fmd-pointer-x', `${((event.clientX - rect.left) / rect.width) * 100}%`)
    glass.style.setProperty('--fmd-pointer-y', `${((event.clientY - rect.top) / rect.height) * 100}%`)
  }
  document.addEventListener('pointermove', onMove, { passive: true })
  return () => document.removeEventListener('pointermove', onMove)
}
