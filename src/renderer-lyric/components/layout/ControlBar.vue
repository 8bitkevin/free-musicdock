<template>
  <div :class="$style.container">
    <transition enter-active-class="animated-fast fadeIn" leave-active-class="animated fadeOut">
      <div v-show="!isShowThemeList" :class="$style.btns" @mousedown="handleLyricMouseDown" @touchstart="handleLyricTouchStart">
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__font_decrease')" :title="$t('desktop_lyric__font_decrease')" @click="handleFontChange('decrease', 1)">
          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-font-decrease" />
          </svg>
        </button>
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__font_increase')" :title="$t('desktop_lyric__font_increase')" @click="handleFontChange('increase', 1)">
          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-font-increase" />
          </svg>
        </button>
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__opacity_decrease')" :title="$t('desktop_lyric__opacity_decrease')" @click="handleOpactiyChange('decrease', 10)" @contextmenu="handleOpactiyChange('decrease', 2)">
          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-opactiy-decrease" />
          </svg>
        </button>
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__opacity_increase')" :title="$t('desktop_lyric__opacity_increase')" @click="handleOpactiyChange('increase', 10)" @contextmenu="handleOpactiyChange('increase', 2)">
          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-opactiy-increase" />
          </svg>
        </button>
        <span :class="$style.divider" aria-hidden="true" />
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__' + (setting['desktopLyric.style.isZoomActiveLrc'] ? 'lrc_active_zoom_off' : 'lrc_active_zoom_on'))" :title="$t('desktop_lyric__' + (setting['desktopLyric.style.isZoomActiveLrc'] ? 'lrc_active_zoom_off' : 'lrc_active_zoom_on'))" @click="handleZoomLrc">
          <svg v-if="setting['desktopLyric.style.isZoomActiveLrc']" version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-vibrate-off" />
          </svg>
          <svg v-else version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-vibrate" />
          </svg>
        </button>
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__' + (setting['desktopLyric.isAlwaysOnTop'] ? 'win_top_off' : 'win_top_on'))" :title="$t('desktop_lyric__' + (setting['desktopLyric.isAlwaysOnTop'] ? 'win_top_off' : 'win_top_on'))" @click="handleAlwaysOnTop">
          <svg v-if="setting['desktopLyric.isAlwaysOnTop']" version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-top-off" />
          </svg>
          <svg v-else version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-top-on" />
          </svg>
        </button>
        <span :class="$style.divider" aria-hidden="true" />
        <button type="button" :class="$style.btn" :aria-label="$t('desktop_lyric__' + (setting['desktopLyric.isLock'] ? 'unlock' : 'lock'))" :title="$t('desktop_lyric__' + (setting['desktopLyric.isLock'] ? 'unlock' : 'lock'))" @click="handleLock">
          <svg v-if="setting['desktopLyric.isLock']" version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-unlock" />
          </svg>
          <svg v-else version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-lock" />
          </svg>
        </button>
        <button type="button" :class="[$style.btn, $style.close]" :aria-label="$t('desktop_lyric__close')" :title="$t('desktop_lyric__close')" @click="handleClose">
          <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="20px" viewBox="0 0 24 24" space="preserve">
            <use xlink:href="#icon-close" />
          </svg>
        </button>
      </div>
    </transition>
  </div>
</template>

<script>
import { ref } from '@common/utils/vueTools'
import { setting } from '@lyric/store/state'
import { updateSetting } from '@lyric/store/action'
import useDrag from './useDrag'

export default {
  setup() {
    const isShowThemeList = ref(false)
    const { handleLyricMouseDown, handleLyricTouchStart } = useDrag()

    const handleClose = () => {
      updateSetting({ 'desktopLyric.enable': false })
    }
    const handleLock = () => {
      updateSetting({ 'desktopLyric.isLock': true })
    }
    const handleAlwaysOnTop = () => {
      updateSetting({ 'desktopLyric.isAlwaysOnTop': !setting['desktopLyric.isAlwaysOnTop'] })
    }
    const handleZoomLrc = () => {
      updateSetting({ 'desktopLyric.style.isZoomActiveLrc': !setting['desktopLyric.style.isZoomActiveLrc'] })
    }
    const handleFontChange = (action, step) => {
      let num
      switch (action) {
        case 'increase':
          num = Math.min(setting['desktopLyric.style.fontSize'] + step, 80)
          break
        case 'decrease':
          num = Math.max(setting['desktopLyric.style.fontSize'] - step, 10)
          break
      }
      if (setting['desktopLyric.style.fontSize'] == num) return
      updateSetting({ 'desktopLyric.style.fontSize': num })
    }
    const handleOpactiyChange = (action, step) => {
      let num
      switch (action) {
        case 'increase':
          num = Math.min(setting['desktopLyric.style.opacity'] + step, 100)
          break
        case 'decrease':
          num = Math.max(setting['desktopLyric.style.opacity'] - step, 6)
          break
      }
      if (setting['desktopLyric.style.opacity'] == num) return
      updateSetting({ 'desktopLyric.style.opacity': num })
    }
    return {
      setting,
      isShowThemeList,

      handleClose,
      handleLock,
      handleAlwaysOnTop,
      handleZoomLrc,
      handleFontChange,
      handleOpactiyChange,
      handleLyricMouseDown,
      handleLyricTouchStart,
    }
  },
}
</script>

<style lang="less" module>
.container {
  position: relative;
}

.btns {
  display: flex;
  flex-flow: row nowrap;
  gap: 2px;
  align-items: center;
  max-width: calc(100vw - 36px);
  padding: 4px;
  overflow-x: auto;
  border-radius: 999px;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.btn {
  display: grid;
  flex: 0 0 var(--fmd-control-sm);
  place-items: center;
  width: var(--fmd-control-sm);
  min-height: var(--fmd-control-sm);
  padding: 0;
  border: none;
  border-radius: 50%;
  outline: 2px solid transparent;
  outline-offset: 1px;
  background: transparent;
  color: rgb(255 255 255 / 0.78);
  cursor: pointer;
  transition: background-color 160ms var(--fmd-ease), color 160ms var(--fmd-ease), transform 160ms var(--fmd-ease);

  svg {
    width: 17px;
    height: 17px;
  }

  &:hover {
    background: rgb(255 255 255 / 0.12);
    color: #fff;
  }

  &:active {
    transform: scale(0.92);
  }

  &:focus-visible {
    outline-color: var(--color-primary, #4daf7c);
    background: rgb(255 255 255 / 0.12);
    color: #fff;
  }
}

.close:hover {
  background: rgb(255 66 69 / 0.22);
  color: #ff9d9f;
}

.divider {
  flex: 0 0 1px;
  width: 1px;
  height: 14px;
  margin: 0 3px;
  background: rgb(255 255 255 / 0.16);
}

@media (prefers-reduced-motion: reduce) {
  .btn {
    transition: none;

    &:active {
      transform: none;
    }
  }
}
</style>
