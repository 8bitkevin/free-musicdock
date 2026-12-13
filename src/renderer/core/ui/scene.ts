/*
 * Free MusicDock · 场景渲染。
 * 把主题的场景定义（光斑构图）画成一张有景深的背景图，铺在窗口最底层。
 * 玻璃只有在有结构的背景上才成立：上亮下暗的基色给出纵深，散景光点提供可被折射的细部。
 * 图片是静态的——背景一旦持续运动，所有磨砂面板都要逐帧重算模糊。
 */
import { deriveScene } from '@common/theme/scene'

const LAYER_ID = 'fmd-scene'

const mulberry32 = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const toRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = toRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 大光斑：中心到边缘平滑消散 */
const drawBlob = (ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, hex: string, alpha: number) => {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(rx, ry)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, rgba(hex, alpha))
  g.addColorStop(0.5, rgba(hex, alpha * 0.62))
  g.addColorStop(1, rgba(hex, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** 散景：有可辨圆形轮廓的柔焦光点 */
const drawBokeh = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, hex: string, alpha: number) => {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(r, r)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, rgba(hex, alpha))
  g.addColorStop(0.6, rgba(hex, alpha * 0.96))
  g.addColorStop(0.78, rgba(hex, alpha * 0.72))
  g.addColorStop(0.92, rgba(hex, alpha * 0.22))
  g.addColorStop(1, rgba(hex, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export const renderScene = (scene: FMD.ThemeScene, w: number, h: number): string => {
  const res = Math.min(1, 1500 / w)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, Math.round(w * res))
  canvas.height = Math.max(2, Math.round(h * res))
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return ''
  ctx.scale(res, res)
  const rnd = mulberry32(scene.seed)
  const m = Math.max(w, h)
  const dark = scene.scheme == 'dark'

  const base = ctx.createLinearGradient(0, 0, w * 0.3, h)
  base.addColorStop(0, scene.top)
  base.addColorStop(0.5, scene.mid)
  base.addColorStop(1, scene.bottom)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)

  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
  for (const [cx, cy, rx, ry, color, alpha] of scene.blobs) {
    drawBlob(ctx, cx * w, cy * h, rx * m, ry * m, color, dark ? alpha * 0.58 : alpha)
  }
  for (let i = 0; i < scene.bokeh; i++) {
    const r = (0.028 + rnd() * rnd() * 0.1) * m
    const warm = rnd() < scene.warmShare
    const alpha = (dark ? 0.11 : 0.2) + rnd() * (dark ? 0.18 : 0.26)
    // 散景偏向窗口左缘与下缘：中间总被内容面板盖住，只有浮在场景上的玻璃
    //（导航片、播放坞）折射得到它们
    const u = rnd()
    const v = rnd()
    const band = rnd()
    const left = band < 0.4
    const x = left ? u * 0.1 : u
    const y = band >= 0.4 && band < 0.65 ? 0.8 + v * 0.2 : v
    // 导航列的光斑压暗：太亮会让未选中的导航片看着像被悬停
    drawBokeh(ctx, x * w, y * h, r, warm ? scene.warm : scene.glow, left ? alpha * 0.55 : alpha)
  }
  ctx.globalCompositeOperation = 'source-over'

  // 暗角：把视线收到中间，边缘下沉
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.42, m * 0.2, w * 0.5, h * 0.5, m * 0.78)
  vignette.addColorStop(0, rgba(scene.bottom, 0))
  vignette.addColorStop(1, rgba(scene.bottom, dark ? 0.46 : 0.2))
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)

  // 极轻的抖动压住暗部色带；不能叠成一层白雾，否则玻璃后面没东西可看
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    const n = (rnd() - 0.5) * 2.2
    data[i]! += n
    data[i + 1]! += n
    data[i + 2]! += n
  }
  ctx.putImageData(image, 0, 0)

  return canvas.toDataURL('image/jpeg', 0.94)
}

/**
 * 主题 → 场景。内置主题自带手工调校的场景；自定义主题带背景图时直接用背景图，
 * 否则按主色与明暗派生一套。
 */
export const resolveScene = (theme: FMD.Theme): FMD.ThemeScene | null => {
  if (theme.config.scene) return theme.config.scene
  if (theme.isCustom && theme.config.extInfo['--background-image'] != 'none') return null
  return deriveScene(theme.config.themeColors['--color-primary'], theme.isDark)
}

let currentScene: FMD.ThemeScene | null = null
let resizeTimer = 0
let showing: HTMLElement | null = null

const ensureLayer = () => {
  let layer = document.getElementById(LAYER_ID)
  if (layer) return layer
  const root = document.getElementById('root')
  if (!root) return null
  layer = document.createElement('div')
  layer.id = LAYER_ID
  layer.setAttribute('aria-hidden', 'true')
  layer.append(document.createElement('div'), document.createElement('div'))
  root.insertBefore(layer, root.firstChild)
  return layer
}

/** 两块画面交替：新场景画在隐藏的一块上，再淡入到旧场景前面 */
const paint = (url: string) => {
  const layer = ensureLayer()
  if (!layer) return
  const first = layer.firstElementChild as HTMLElement | null
  if (!first) return
  const next = showing == first ? (first.nextElementSibling as HTMLElement | null) : first
  if (!next) return
  const fade = showing != null
  next.style.zIndex = fade ? '2' : '1'
  if (showing) showing.style.zIndex = '1'
  next.style.transition = 'none'
  next.style.opacity = fade ? '0' : '1'
  next.style.backgroundImage = `url("${url}")`
  // 把当前场景图挂到根上：不透出底层的整页视图（播放详情页）复用同一张场景
  document.documentElement.style.setProperty('--fmd-scene-image', `url("${url}")`)
  void next.offsetWidth
  next.style.transition = ''
  next.style.opacity = '1'
  showing = next
}

const repaint = () => {
  if (!currentScene) return
  const url = renderScene(currentScene, window.innerWidth, window.innerHeight)
  if (url) paint(url)
}

/** 应用主题场景；scene 为 null 表示该主题用自己的背景图 */
export const applyScene = (scene: FMD.ThemeScene | null) => {
  currentScene = scene
  const layer = ensureLayer()
  if (!layer) return
  const style = document.documentElement.style
  if (!scene) {
    layer.hidden = true
    style.removeProperty('--fmd-scene-top')
    style.removeProperty('--fmd-scene-mid')
    style.removeProperty('--fmd-scene-bottom')
    style.removeProperty('--fmd-scene-image')
    return
  }
  layer.hidden = false
  style.setProperty('--fmd-scene-top', scene.top)
  style.setProperty('--fmd-scene-mid', scene.mid)
  style.setProperty('--fmd-scene-bottom', scene.bottom)
  repaint()
}

const onResize = () => {
  window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(repaint, 240)
}

/** 窗口尺寸变化后按新尺寸重画场景 */
export const initSceneResize = () => {
  window.addEventListener('resize', onResize)
  return () => window.removeEventListener('resize', onResize)
}
