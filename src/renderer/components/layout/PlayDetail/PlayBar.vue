<template>
  <div v-lens="{ bevel: 22, blur: 20, dispersion: 0.16 }" :class="[$style.footer, 'fmd-glass', 'fmd-glass--hero']">
    <div :class="$style.footerLeft">
      <control-btns />
      <div :class="$style.progressContainer">
        <div :class="$style.progressContent">
          <common-progress-bar
            :class-name="$style.progress"
            :progress="progress"
            :handle-transition-end="handleTransitionEnd"
            :is-active-transition="isActiveTransition"
          />
        </div>
      </div>
      <div :class="$style.timeLabel"><span :class="$style.status" style="margin-right: 15px">{{ status }}</span><span>{{ nowPlayTimeStr }}</span><span style="margin: 0 5px;">/</span><span>{{ maxPlayTimeStr }}</span></div>
    </div>
    <div :class="$style.playControl">
      <div :class="$style.playBtn" :aria-label="$t('player__prev')" @click="playPrev()">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4.6" y="5.4" width="2.1" height="13.2" rx="1.05" />
          <path d="M19.4 6.3c0-.93-1.03-1.5-1.81-1.03l-7.86 4.7a1.2 1.2 0 0 0 0 2.06l7.86 4.7c.78.47 1.81-.1 1.81-1.03V6.3Z" />
        </svg>
      </div>
      <div
        :class="[$style.playBtn, $style.playBtnMain]"
        :aria-label="isPlay ? $t('player__pause') : $t('player__play')"
        @click="togglePlay"
      >
        <svg v-if="isPlay" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="6.6" y="5" width="3.7" height="14" rx="1.85" />
          <rect x="13.7" y="5" width="3.7" height="14" rx="1.85" />
        </svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8.2 6.2c0-.9 1-1.45 1.75-1l7.25 4.66a1.2 1.2 0 0 1 0 2.04L9.95 16.56c-.75.45-1.75-.1-1.75-1V6.2Z" />
        </svg>
      </div>
      <div :class="$style.playBtn" :aria-label="$t('player__next')" @click="playNext()">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="17.3" y="5.4" width="2.1" height="13.2" rx="1.05" />
          <path d="M4.6 6.3c0-.93 1.03-1.5 1.81-1.03l7.86 4.7a1.2 1.2 0 0 1 0 2.06l-7.86 4.7c-.78.47-1.81-.1-1.81-1.03V6.3Z" />
        </svg>
      </div>
    </div>
  </div>
</template>

<script setup>
import { playNext, playPrev, togglePlay } from '@renderer/core/player'
import { status, isPlay } from '@renderer/store/player/state'
import usePlayProgress from '@renderer/utils/compositions/usePlayProgress'

import ControlBtns from './components/ControlBtns.vue'

const {
  nowPlayTimeStr,
  maxPlayTimeStr,
  progress,
  isActiveTransition,
  handleTransitionEnd,
} = usePlayProgress()

</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.footer {
  flex: 0 0 82px;
  overflow: hidden;
  display: flex;
  align-items: center;
  margin: 12px 24px 20px;
  border-radius: 24px;
}
.footerLeft {
  flex: auto;
  display: flex;
  flex-flow: column nowrap;
  padding: 13px 13px 13px 30px;
  overflow: hidden;
}

.progressContainer {
  width: 100%;
  position: relative;
  padding: 3px 0;
}

.progressContent {
  position: relative;
  height: 16px;
  padding: 5px 0;
  width: 100%;
}
.progress {
  height: 100%;
}

.barTransition {
  transition-property: transform;
  transition-timing-function: ease-out;
  transition-duration: 0.2s;
}
.timeLabel {
  width: 100%;
  height: 18px;
  display: flex;
  span {
    font-size: 13px;
  }
}
.status {
  flex: auto;
}

.playControl {
  flex: none;
  height: 100%;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  padding: 0 26px;
  color: var(--fmd-muted);
}
.playBtn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  color: var(--fmd-muted);
  cursor: pointer;
  transition: color 160ms var(--fmd-ease), transform 200ms var(--fmd-ease);

  svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
  }
  &:hover {
    color: var(--fmd-foreground);
  }
  &:active {
    transform: scale(0.92);
  }
  &:focus-visible {
    outline: 2px solid var(--fmd-accent);
    outline-offset: 2px;
  }
}
/* 主播放按钮与播放坞一致：一块"光"（暗色下纯白，亮色下着墨） */
.playBtnMain {
  width: 46px;
  height: 46px;
  background: var(--fmd-hi-skin);
  color: var(--fmd-hi-ink);
  box-shadow: var(--fmd-hi-light);

  svg {
    width: 22px;
    height: 22px;
  }
  &:hover {
    color: var(--fmd-hi-ink);
    box-shadow: var(--fmd-hi-light), 0 0 0 5px var(--fmd-selection);
  }
}

@media (prefers-reduced-motion: reduce) {
  .playBtn { transition: none; }
}

</style>
