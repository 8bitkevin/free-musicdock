<template>
  <div :class="[$style.content, { [$style.idle]: !isActive }]">
    <canvas ref="dom_canvas" :class="$style.canvas" />
  </div>
</template>

<script>
import { ref, onBeforeUnmount, onMounted } from '@common/utils/vueTools'
import { getAnalyser } from '@renderer/plugins/player'
import { isPlay } from '@renderer/store/player/state'
import {
  SILK_DEFAULT_ZONE,
  SILK_IDLE_BANDS,
  computeBands,
  createSilkPainter,
  mixHue,
  parseHue,
  smoothBands,
} from '@common/utils/effects/silkWave'

// 丝绸声波（Siri 风格）：绘制数学在 @common/utils/effects/silkWave，这里只做接线。
// 领地（zone）解决与歌词/封面的冲突：动效装饰不进文本阅读区（行业惯例）。
// mode="ring" 时锚定元素按黑胶唱片处理：圆心=元素中心，光环贴着盘沿呼吸。
const BASE_HUE = 212 // 截图质感的基准蓝
// 锚定元素缺失时的回落领地：收在左栏附近，不横穿歌词
const FALLBACK_ZONE = { x0: 0.02, x1: 0.42, cy: 0.44, span: 0.17 }
// 环形模式锚定缺失时的回落圆位（左栏中上方）
const FALLBACK_RING = { cx: 0.2, cy: 0.44, radius: 0.24 }

export default {
  props: {
    // 封面等锚定元素的 CSS 选择器；命中后波束以该元素的中心与尺寸推导领地
    anchor: {
      type: String,
      default: '',
    },
    // 'ribbon'（默认，丝带）| 'ring'（环形声浪，锚定元素需为正方形唱片）
    mode: {
      type: String,
      default: 'ribbon',
    },
  },
  setup(props) {
    const dom_canvas = ref(null)
    const isActive = ref(false)

    const painter = createSilkPainter()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    let ctx = null
    let analyser = getAnalyser()
    let dataArray = null
    let bands = null
    let rafId = 0
    let lastTime = 0
    let width = 0
    let height = 0
    let zone = null
    let ring = null

    const applyThemeHue = () => {
      const primary = getComputedStyle(document.documentElement).getPropertyValue('--color-primary')
      painter.setHue(mixHue(BASE_HUE, parseHue(primary) ?? BASE_HUE, 0.22))
      // 波按暗底设计；浅色 scheme 压低成氛围光，避免抢歌词与内容
      painter.setDim(document.documentElement.dataset.theme === 'light' ? 0.42 : 1)
    }

    // 由锚定元素 rect 推导：ribbon 领地（宽 1.44 倍封面）或 ring 圆位（圆心=盘心，光环贴盘沿）。
    // 每次都重新查询节点：封面 img 由 musicInfo.pic 异步出现，一次性查询会永远落空。
    const measureZone = () => {
      const canvas = dom_canvas.value
      if (!canvas) return
      // 选择器规范化：裸名按 class 处理（"fmd-cover-anchor" 与 ".fmd-cover-anchor" 等价）
      const sel = props.anchor ? props.anchor.trim() : ''
      const selector = sel && /^[.#[\[]/.test(sel) ? sel : sel ? `.${sel}` : ''
      const anchorEl = selector ? document.querySelector(selector) : null
      if (anchorEl) {
        const c = canvas.getBoundingClientRect()
        const a = anchorEl.getBoundingClientRect()
        if (a.width > 4 && a.height > 4 && c.width > 4 && c.height > 4) {
          const cx = (a.left + a.width / 2 - c.left) / c.width
          const cy = (a.top + a.height / 2 - c.top) / c.height
          if (props.mode === 'ring') {
            // 半径取盘径的一半再放宽 6%，让光圈恰好骑在盘沿上；单位为画布高的比例
            ring = {
              cx,
              cy,
              radius: ((a.width / 2) * 1.06) / c.height,
            }
            zone = null
            return
          }
          const halfW = (a.width * 0.72) / c.width
          zone = {
            x0: cx - halfW,
            x1: cx + halfW,
            cy,
            span: Math.min(0.3, (a.height * 0.3) / c.height),
          }
          ring = null
          return
        }
      }
      if (props.mode === 'ring') {
        ring = FALLBACK_RING
        zone = null
      } else {
        zone = FALLBACK_ZONE
        ring = null
      }
    }

    const resize = () => {
      const canvas = dom_canvas.value
      if (!canvas) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      measureZone()
      if (reducedMotion.matches && !rafId) renderStatic()
    }

    // 静止姿态：reduced-motion 降级或暂停淡出前的最后画面
    const renderStatic = () => {
      if (!ctx) return
      painter.render(surface(), SILK_IDLE_BANDS, 1.0)
    }

    const surface = () => {
      return { ctx, width, height, zone: ring ? undefined : zone ?? SILK_DEFAULT_ZONE, ring: ring ?? undefined }
    }

    // 锚定周期重测：封面异步出现、评论区开合、换歌换图都会改变锚定几何；
    // 500ms 一次的 rect 读取远低于布局预算，比一次性 ResizeObserver 更能自愈。
    const MEASURE_INTERVAL = 500
    let lastMeasure = 0

    const frame = now => {
      const dt = Math.min(80, now - lastTime)
      lastTime = now
      if (now - lastMeasure > MEASURE_INTERVAL) {
        lastMeasure = now
        measureZone()
      }
      if (analyser && dataArray) {
        analyser.getByteFrequencyData(dataArray)
        bands = smoothBands(bands, computeBands(dataArray), dt)
      } else {
        bands = smoothBands(bands, SILK_IDLE_BANDS, dt)
      }
      painter.render(surface(), bands, now / 1000)
      rafId = window.requestAnimationFrame(frame)
    }

    const handlePlay = () => {
      if (!analyser) analyser = getAnalyser()
      if (analyser && !dataArray) dataArray = new Uint8Array(analyser.frequencyBinCount)
      applyThemeHue()
      measureZone()
      isActive.value = true
      if (reducedMotion.matches) {
        renderStatic()
        return
      }
      lastTime = performance.now()
      if (!rafId) rafId = window.requestAnimationFrame(frame)
    }

    const handlePause = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      isActive.value = false // 最后一帧保留在画布上，由 CSS 淡出
    }

    window.app_event.on('play', handlePlay)
    window.app_event.on('pause', handlePause)
    window.app_event.on('error', handlePause)
    window.addEventListener('resize', resize)
    onBeforeUnmount(() => {
      handlePause()
      window.app_event.off('play', handlePlay)
      window.app_event.off('pause', handlePause)
      window.app_event.off('error', handlePause)
      window.removeEventListener('resize', resize)
    })

    onMounted(() => {
      const canvas = dom_canvas.value
      ctx = canvas.getContext('2d')
      measureZone()
      resize()
      applyThemeHue()
      if (isPlay.value) handlePlay()
    })

    return {
      dom_canvas,
      isActive,
    }
  },
}
</script>

<style lang="less" module>
.content {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  // 垫在 .bg 之上、内容与歌词之下（DOM 顺序在 .bg 之后，同为 -1）
  z-index: -1;
  transition: opacity 480ms var(--fmd-ease, ease-out);

  &.idle {
    opacity: 0;
  }
}

.canvas {
  width: 100%;
  height: 100%;
}

@media (prefers-reduced-motion: reduce) {
  .content {
    transition: none;
  }
}
</style>
