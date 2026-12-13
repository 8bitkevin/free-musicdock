<template>
  <div v-lens="{ bevel: 22, blur: 20, dispersion: 0.16 }" :class="['player-dock', `player-dock--${variant}`, 'fmd-glass', 'fmd-glass--hero']">
    <div class="player-dock__cover-bg" :style="coverStyle" aria-hidden="true" />

    <div class="player-dock__track">
      <button class="player-dock__cover" type="button" :aria-label="$t('player__pic_tip')" @contextmenu="handleToMusicLocation" @click="showPlayerDetail">
        <img v-if="musicInfo.pic" :src="musicInfo.pic" decoding="async" @error="imgError">
        <span v-else class="player-dock__empty-cover" aria-hidden="true"><i /><i /><i /><i /></span>
      </button>
      <div class="player-dock__info">
        <button class="player-dock__title" type="button" :aria-label="title + $t('copy_tip')" @click="handleCopy(title)">
          {{ title || 'Free MusicDock' }}
        </button>
        <span class="player-dock__status">{{ statusText }}</span>
      </div>
    </div>

    <div class="player-dock__center">
      <div class="player-dock__transport" role="group" :aria-label="$t('player__play')">
        <button class="player-dock__transport-btn" type="button" :aria-label="$t('player__prev')" @click="playPrev()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4.6" y="5.4" width="2.1" height="13.2" rx="1.05" />
            <path d="M19.4 6.3c0-.93-1.03-1.5-1.81-1.03l-7.86 4.7a1.2 1.2 0 0 0 0 2.06l7.86 4.7c.78.47 1.81-.1 1.81-1.03V6.3Z" />
          </svg>
        </button>
        <button
          class="player-dock__transport-btn player-dock__transport-btn--main"
          type="button"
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
        </button>
        <button class="player-dock__transport-btn" type="button" :aria-label="$t('player__next')" @click="playNext()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="17.3" y="5.4" width="2.1" height="13.2" rx="1.05" />
            <path d="M4.6 6.3c0-.93 1.03-1.5 1.81-1.03l7.86 4.7a1.2 1.2 0 0 1 0 2.06l-7.86 4.7c-.78.47-1.81-.1-1.81-1.03V6.3Z" />
          </svg>
        </button>
      </div>
      <div class="player-dock__timeline">
        <span>{{ nowPlayTimeStr }}</span>
        <common-progress-bar
          v-if="!isShowPlayerDetail"
          class-name="player-dock__progress"
          :progress="progress"
          :handle-transition-end="handleTransitionEnd"
          :is-active-transition="isActiveTransition"
        />
        <span>{{ maxPlayTimeStr }}</span>
      </div>
    </div>

    <div class="player-dock__actions">
      <ControlBtns />
      <GlassButton variant="ghost" size="sm" icon-only :aria-label="$t('player__queue_title')" @click="queueOpen = true">
        <svg class="player-dock__queue-icon" viewBox="0 0 24 24" aria-hidden="true">
          <use xlink:href="#icon-queue" />
        </svg>
      </GlassButton>
    </div>
    <PlayQueue v-model:open="queueOpen" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from '@common/utils/vueTools'
import { useRouter } from '@common/utils/vueRouter'
import { clipboardWriteText } from '@common/utils/electron'
import ControlBtns from './ControlBtns.vue'
import GlassButton from '@renderer/components/glass/GlassButton.vue'
import PlayQueue from './PlayQueue.vue'
import usePlayProgress from '@renderer/utils/compositions/usePlayProgress'
import { statusText, musicInfo, isShowPlayerDetail, isPlay, playInfo, playMusicInfo } from '@renderer/store/player/state'
import { setMusicInfo, setShowPlayerDetail } from '@renderer/store/player/action'
import { appSetting } from '@renderer/store/setting'
import { togglePlay, playNext, playPrev } from '@renderer/core/player'
import { LIST_IDS } from '@common/constants'
import { formatMusicName } from '@renderer/utils'

withDefaults(defineProps<{ variant?: 'full' | 'middle' | 'mini' }>(), { variant: 'middle' })

const router = useRouter()
const queueOpen = ref(false)
const { nowPlayTimeStr, maxPlayTimeStr, progress, isActiveTransition, handleTransitionEnd } = usePlayProgress()

const showPlayerDetail = () => {
  if (playMusicInfo.musicInfo) setShowPlayerDetail(true)
}
const handleCopy = (text: string) => clipboardWriteText(text)
const imgError = () => setMusicInfo({ pic: null })
const handleToMusicLocation = () => {
  const listId = playMusicInfo.listId
  if (!listId || listId == LIST_IDS.DOWNLOAD || !playMusicInfo.musicInfo || playInfo.playIndex == -1) return
  void router.push({ path: '/list', query: { id: listId, scrollIndex: playInfo.playIndex } })
}

const title = computed(() => musicInfo.name
  ? formatMusicName(appSetting['download.fileName'], musicInfo.name, musicInfo.singer)
  : '')
const coverStyle = computed(() => musicInfo.pic
  ? { backgroundImage: `url("${musicInfo.pic.replace(/"/g, '%22')}")` }
  : {})
</script>

<style lang="less" scoped src="./PlayerDock.less"></style>
