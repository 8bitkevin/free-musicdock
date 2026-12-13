<template>
  <div
    class="preview"
    :data-scheme="scheme"
    :style="style"
    aria-hidden="true"
  >
    <span class="sheet" />
    <span class="chip" />
    <span class="chip hi" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { renderScene } from '@renderer/core/ui/scene'

/**
 * 主题缩略图：用真实的场景渲染器出图，预览即所得。
 * scene 为空且带 image 时（自定义图片主题）直接显示图片。
 */
const props = defineProps<{
  scene?: FMD.ThemeScene | null
  image?: string
}>()

const url = computed(() => props.scene && !props.image ? renderScene(props.scene, 264, 156) : '')
const scheme = computed(() => props.scene?.scheme ?? 'light')

const style = computed(() => {
  if (props.image) return { backgroundImage: `url("${props.image}")` }
  return url.value ? { backgroundImage: `url("${url.value}")` } : undefined
})
</script>

<style scoped>
.preview {
  --pv-hi: #ffffff;
  --pv-hi-ink: #1a1330;
  --pv-sheet: rgb(22 14 52 / 0.6);
  --pv-rim: rgb(255 255 255 / 0.16);
  position: relative;
  width: 100%;
  aspect-ratio: 264 / 156;
  overflow: hidden;
  border-radius: 14px;
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  box-shadow:
    inset 0 0 0 1px var(--pv-rim),
    inset 0 1px 0 rgb(255 255 255 / 0.3),
    0 1px 2px rgb(0 0 0 / 0.18),
    0 8px 20px -8px rgb(0 0 0 / 0.4);
}

.preview[data-scheme='light'] {
  --pv-hi: #1c2a24;
  --pv-hi-ink: #ffffff;
  --pv-sheet: rgb(255 255 255 / 0.62);
  --pv-rim: rgb(255 255 255 / 0.9);
}

/* 缩略图里放一块面板和两片导航：一眼看出这套主题的材质与"光"在哪 */
.sheet,
.chip {
  position: absolute;
  display: block;
}

.sheet {
  inset: 16% 11% 13% 34%;
  border-radius: 7px;
  background: var(--pv-sheet);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.3),
    0 4px 10px -3px rgb(0 0 0 / 0.3);
}

.chip {
  top: 16%;
  left: 9%;
  width: 15%;
  aspect-ratio: 1;
  border-radius: 36%;
  background: rgb(255 255 255 / 0.12);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.4),
    inset 0 0 0 1px rgb(255 255 255 / 0.14);
}

.preview[data-scheme='light'] .chip {
  background: rgb(255 255 255 / 0.6);
  box-shadow:
    inset 0 1px 0 #fff,
    inset 0 0 0 1px rgb(255 255 255 / 0.9),
    0 3px 7px -2px rgb(0 0 0 / 0.25);
}

.hi {
  top: calc(16% + 15% * 1.56 + 10%);
  background: linear-gradient(180deg, #fff, #ece7fb);
  box-shadow: 0 4px 9px -2px rgb(0 0 0 / 0.4);
}

.preview[data-scheme='light'] .hi {
  background: linear-gradient(180deg, #26362f, #15211c);
}
</style>
