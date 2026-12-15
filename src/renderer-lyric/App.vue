<template>
  <div id="container" :class="[{ lock: setting['desktopLyric.isLock'] }, { hide: isHide || isHoverHide }]">
    <div id="main">
      <transition enter-active-class="animated-fast fadeIn" leave-active-class="animated-fast fadeOut">
        <div v-show="!setting['desktopLyric.isLock']" class="control-bar">
          <layout-control-bar />
        </div>
      </transition>
      <layout-lyric-vertical v-if="setting['desktopLyric.direction'] == 'vertical'" class="lyric-view" />
      <layout-lyric-horizontal v-else class="lyric-view" />
      <transition enter-active-class="animated-fast fadeIn" leave-active-class="animated-fast fadeOut">
        <common-audio-visualizer v-if="setting['desktopLyric.audioVisualization']" :zone="{ x0: 0.06, x1: 0.94, cy: 0.82, span: 0.14 }" />
      </transition>
    </div>
    <template v-if="isShowResize">
      <div class="resize resize-left" @mousedown.self="handleMouseDown('left', $event)" @touchstart.self="handleTouchDown('left', $event)" />
      <div class="resize resize-top" @mousedown.self="handleMouseDown('top', $event)" @touchstart.self="handleTouchDown('top', $event)" />
      <div class="resize resize-right" @mousedown.self="handleMouseDown('right', $event)" @touchstart.self="handleTouchDown('right', $event)" />
      <div class="resize resize-bottom" @mousedown.self="handleMouseDown('bottom', $event)" @touchstart.self="handleTouchDown('bottom', $event)" />
      <div class="resize resize-top-left" @mousedown.self="handleMouseDown('top-left', $event)" @touchstart.self="handleTouchDown('top-left', $event)" />
      <div class="resize resize-top-right" @mousedown.self="handleMouseDown('top-right', $event)" @touchstart.self="handleTouchDown('top-right', $event)" />
      <div class="resize resize-bottom-left" @mousedown.self="handleMouseDown('bottom-left', $event)" @touchstart.self="handleTouchDown('bottom-left', $event)" />
      <div class="resize resize-bottom-right" @mousedown.self="handleMouseDown('bottom-right', $event)" @touchstart.self="handleTouchDown('bottom-right', $event)" />
    </template>
    <layout-icons />
  </div>
</template>

<script setup>
import useWindowSize from '@lyric/useApp/useWindowSize'
import useHoverHide from '@lyric/useApp/useHoverHide'
import { onMounted } from '@common/utils/vueTools'
import { setting } from '@lyric/store/state'
import { sendConnectMainWindowEvent } from '@lyric/utils/ipc'
import useCommon from '@lyric/useApp/useCommon'
import useLyric from '@lyric/useApp/useLyric'
import useTheme from '@lyric/useApp/useTheme'
import { init as initLyricPlayer } from '@lyric/core/lyric'
import usePauseHide from '@lyric/useApp/usePauseHide'

const isShowResize = window.os != 'windows'
useCommon()
const { handleMouseDown, handleTouchDown } = useWindowSize()
const isHoverHide = useHoverHide()
useLyric()
useTheme()
const isHide = usePauseHide()


onMounted(() => {
  initLyricPlayer()
  sendConnectMainWindowEvent()
})

</script>

<style lang="less">
@import './assets/styles/index.less';
@import './assets/styles/layout.less';

:root {
  --fmd-lyric-surface: rgb(28 31 45 / 0.24);
  --fmd-lyric-surface-hover: rgb(28 31 45 / 0.36);
  --fmd-lyric-solid: #20222e;
  --fmd-lyric-edge: rgb(255 255 255 / 0.18);
  --fmd-radius-lg: 24px;
  --fmd-control-sm: 28px;
  --fmd-ease: cubic-bezier(0.22, 0.68, 0, 1.01);
}

[data-theme='dark'] {
  --fmd-lyric-surface: rgb(12 14 24 / 0.32);
  --fmd-lyric-surface-hover: rgb(12 14 24 / 0.44);
  --fmd-lyric-solid: #151720;
}

body {
  box-sizing: border-box;
  height: 100vh;
  overflow: hidden;
  color: #fff;
  user-select: none;
}

#root {
  height: 100%;
}

#container {
  box-sizing: border-box;
  height: 100%;
  padding: 6px;
  opacity: 1;
  transition: opacity 240ms var(--fmd-ease);

  &.lock #main {
    background: transparent;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    box-shadow: none;
  }

  &.hide {
    opacity: 0.05;

    &:not(.lock):hover {
      opacity: 1;
    }
  }
}

@resize-width: 6px;
.resize {
  z-index: 3;
}
.resize-left {
  position: absolute;
  left: 0;
  top: 0;
  height: 100%;
  width: @resize-width;
  cursor: ew-resize;
}
.resize-right {
  position: absolute;
  right: 0;
  top: 0;
  height: 100%;
  width: @resize-width;
  cursor: ew-resize;
}
.resize-top {
  position: absolute;
  left: 0;
  top: 0;
  height: 4px;
  width: 100%;
  cursor: ns-resize;
}
.resize-bottom {
  position: absolute;
  left: 0;
  bottom: 0;
  height: @resize-width;
  width: 100%;
  cursor: ns-resize;
}
.resize-top-left {
  position: absolute;
  left: 0;
  top: 0;
  width: @resize-width;
  height: @resize-width;
  cursor: nwse-resize;
}
.resize-top-right {
  position: absolute;
  right: 0;
  top: 0;
  width: @resize-width;
  height: @resize-width;
  cursor: nesw-resize;
}
.resize-bottom-left {
  position: absolute;
  left: 0;
  bottom: 0;
  width: @resize-width;
  height: @resize-width;
  cursor: nesw-resize;
}
.resize-bottom-right {
  position: absolute;
  right: 0;
  bottom: 0;
  width: @resize-width;
  height: @resize-width;
  cursor: nwse-resize;
}

#main {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  border-radius: var(--fmd-radius-lg);
  background-color: var(--fmd-lyric-surface);
  background-image: linear-gradient(135deg, rgb(255 255 255 / 0.08), transparent 46%);
  -webkit-backdrop-filter: blur(18px) saturate(1.35);
  backdrop-filter: blur(18px) saturate(1.35);
  box-shadow:
    inset 0 0 0 1px var(--fmd-lyric-edge),
    inset 0 1px 0 rgb(255 255 255 / 0.12),
    0 10px 30px rgb(0 0 0 / 0.14);
  transition: background-color 220ms var(--fmd-ease), box-shadow 220ms var(--fmd-ease);

  &:hover {
    background-color: var(--fmd-lyric-surface-hover);
  }

  &:hover .control-bar,
  .control-bar:focus-within {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

.control-bar {
  position: absolute;
  z-index: 2;
  top: 10px;
  left: 50%;
  max-width: calc(100% - 24px);
  opacity: 0;
  transform: translate(-50%, -4px);
  transition: opacity 180ms var(--fmd-ease), transform 220ms var(--fmd-ease);
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  #main {
    background: var(--fmd-lyric-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  #container,
  #main,
  .control-bar {
    transition: none;
  }

  #main:hover .control-bar,
  .control-bar:focus-within {
    transform: translate(-50%, 0);
  }
}
</style>
