<template>
  <div :class="[$style.content, { [$style.idle]: !isActive }]">
    <canvas ref="dom_canvas" :class="$style.canvas" />
  </div>
</template>

<script>
import { ref, onBeforeUnmount, onMounted, watch } from '@common/utils/vueTools'
import { useEvent, getAnalyserDataArray } from '@lyric/core/mainWindowChannel'
import { setting } from '@lyric/store/state'
import { computeBands, createSilkPainter, smoothBands } from '@common/utils/effects/silkWave'

// 丝绸声波（Siri 风格）：频谱由主窗口经 send_analyser_data_array 转发，绘制数学共用 silkWave 引擎。
// zone 领地让波沉底为声浪带，不与歌词文字重叠。
//
// 激活采用数据驱动自愈而非状态推送：频谱本身就是播放状态——播放时非零、暂停/静默时归零。
// 组件挂载即拉数据，这样无论窗口何时打开、set_play/set_status 推送是否被错过，波都能自动出现与淡出，
// 不会出现「错过一次性推送就一直休眠」的竞态。
const SILENCE_LEVEL = 0.015
const SILENCE_MS = 1200

export default {
  props: {
    zone: {
      type: Object,
      default: null,
    },
  },
  setup(props) {
    const dom_canvas = ref(null)
    const isActive = ref(false)

    const painter = createSilkPainter()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    let ctx = null
    let bands = null
    let rafId = 0
    let pollId = 0
    let lastTime = 0
    let silenceMs = 0
    let width = 0
    let height = 0

    // 歌词窗口底是深色玻璃/桌面，浅色 scheme 下也压一点，保证歌词可读
    painter.setDim(document.documentElement.dataset.theme === 'light' ? 0.6 : 1)

    const resize = () => {
      const canvas = dom_canvas.value
      if (!canvas) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (reducedMotion.matches) renderStatic()
    }

    // 静止姿态：reduced-motion 降级时用
    const renderStatic = () => {
      if (!ctx) return
      painter.render({ ctx, width, height, zone: props.zone ?? undefined }, { level: 0.14, bass: 0.18, lowMid: 0.1, mid: 0.07, treble: 0.05 }, 1.0)
    }

    const stopTimers = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (pollId) {
        window.clearInterval(pollId)
        pollId = 0
      }
    }

    const activate = () => {
      isActive.value = true
      silenceMs = 0
      if (pollId) {
        window.clearInterval(pollId)
        pollId = 0
      }
      if (reducedMotion.matches) {
        renderStatic()
        return
      }
      lastTime = performance.now()
      if (!rafId) rafId = window.requestAnimationFrame(getAnalyserDataArray)
    }

    // 静默超时：淡出并转入慢轮询待命，直到频谱再次出现非零数据
    const deactivate = () => {
      isActive.value = false
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (!pollId) pollId = window.setInterval(() => {
        if (!rafId) getAnalyserDataArray()
      }, 400)
    }

    useEvent((event) => {
      if (event.action == 'send_analyser_data_array') {
        renderData(event.data)
      }
    })

    const renderData = dataArray => {
      const now = performance.now()
      const dt = Math.min(80, now - lastTime)
      lastTime = now
      bands = smoothBands(bands, computeBands(dataArray), dt)
      painter.render({ ctx, width, height, zone: props.zone ?? undefined }, bands, now / 1000)
      if (bands.level < SILENCE_LEVEL) silenceMs += dt
      else silenceMs = 0
      // 频谱回来了：立即激活并停掉慢轮询（快循环由下方统一续链）
      if (!isActive.value && silenceMs === 0) {
        isActive.value = true
        silenceMs = 0
        if (pollId) {
          window.clearInterval(pollId)
          pollId = 0
        }
      }
      // 连续静默：淡出，转入慢轮询让出 IPC 与 CPU
      if (isActive.value && silenceMs > SILENCE_MS) deactivate()
      // 快循环续链（慢轮询响应时 rafId 为 0，不续）
      if (rafId) rafId = window.requestAnimationFrame(getAnalyserDataArray)
    }

    watch(() => setting['desktopLyric.audioVisualization'], (enable) => {
      if (!enable) {
        isActive.value = false
        stopTimers()
      } else {
        activate()
      }
    })
    window.addEventListener('resize', resize)
    onBeforeUnmount(() => {
      isActive.value = false
      stopTimers()
      window.removeEventListener('resize', resize)
    })

    onMounted(() => {
      const canvas = dom_canvas.value
      ctx = canvas.getContext('2d')
      resize()
      activate()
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
