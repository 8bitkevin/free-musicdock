<template lang="pug">
transition(enter-active-class="animated slideInRight" leave-active-class="animated slideOutDown" @after-enter="handleAfterEnter" @after-leave="handleAfterLeave")
  div(v-if="isShowPlayerDetail" :class="[$style.container, { fullscreen: isFullscreen }]" @contextmenu="handleContextMenu")
    div(:class="$style.bg")
    //- div(:class="$style.bg" :style="bgStyle")
    //- div(:class="$style.bg2")
    ControlBtnsLeftHeader(v-if="appSetting['common.controlBtnPosition'] == 'left'")
    ControlBtnsRightHeader(v-else)
    div(:class="[$style.main, {[$style.showComment]: isShowPlayComment}]")
      div.left(:class="$style.left")
        div(:class="$style.info")
          div(:class="$style.coverBox")
            div(ref="dom_disc" :class="$style.disc")
              img(v-if="musicInfo.pic" :class="[$style.img, 'fmd-cover-anchor']" :src="musicInfo.pic")
      transition(enter-active-class="animated fadeIn" leave-active-class="animated fadeOut")
        div(v-if="visibled" :class="$style.rightWrap")
          // 歌曲信息置于歌词区顶部（QQ 音乐式布局）
          div(:class="$style.trackHeader")
            p
              | {{ musicInfo.name }}
              span(v-if="musicInfo.singer" :class="$style.singer") - {{ musicInfo.singer }}
          LyricPlayer
      music-comment(v-if="visibled" :class="$style.comment" :show="isShowPlayComment" :music-info="playMusicInfo.musicInfo" @close="hideComment")
    transition(enter-active-class="animated fadeIn" leave-active-class="animated fadeOut")
      play-bar(v-if="visibled")
    transition(enter-active-class="animated-slow fadeIn" leave-active-class="animated-slow fadeOut")
      common-audio-visualizer(v-if="appSetting['player.audioVisualization'] && visibled" anchor=".fmd-cover-anchor" mode="ring")
</template>


<script>
import { ref, watch, onBeforeUnmount } from '@common/utils/vueTools'
import { isFullscreen } from '@renderer/store'
import { isPlay } from '@renderer/store/player/state'
import {
  isShowPlayerDetail,
  isShowPlayComment,
  musicInfo,
  playMusicInfo,
} from '@renderer/store/player/state'
import {
  setShowPlayerDetail,
  setShowPlayComment,
  setShowPlayLrcSelectContentLrc,
} from '@renderer/store/player/action'
import LyricPlayer from './LyricPlayer.vue'
import PlayBar from './PlayBar.vue'
import MusicComment from './components/MusicComment/index.vue'
import ControlBtnsLeftHeader from './ControlBtnsLeftHeader.vue'
import ControlBtnsRightHeader from './ControlBtnsRightHeader.vue'
import { registerAutoHideMounse, unregisterAutoHideMounse } from './autoHideMounse'
import { appSetting } from '@renderer/store/setting'
import { closeWindow, maxWindow, minWindow, setFullScreen } from '@renderer/utils/ipc'

// 黑胶转速：9s 一圈（33⅓ RPM 视觉上太快，慢转更显质感）
const SPIN_SPEED = 360 / 9
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

export default {
  name: 'CorePlayDetail',
  components: {
    ControlBtnsLeftHeader,
    ControlBtnsRightHeader,
    LyricPlayer,
    PlayBar,
    MusicComment,
  },
  setup() {
    // 正常情况下由入场动画结束时置真；若挂载时详情页已是打开状态（没有入场动画），就直接可见
    const visibled = ref(isShowPlayerDetail.value)

    let clickTime = 0

    // 唱片旋转器：播放匀速转动，暂停惯性滑停（速度指数衰减而非瞬间冻结）
    const dom_disc = ref(null)
    let spinRaf = 0
    let spinLast = 0
    let spinAngle = 0
    let spinSpeed = 0
    const spinTick = (now) => {
      const dt = Math.min(64, spinLast ? now - spinLast : 16)
      spinLast = now
      const target = isPlay.value && !reducedMotion.matches ? SPIN_SPEED : 0
      // 起转快（0.6s 内到位），滑停慢（约 1.4s 指数衰减）
      const ease = target > spinSpeed ? Math.min(1, dt / 600) : Math.min(1, dt / 1400)
      spinSpeed += (target - spinSpeed) * ease
      if (spinSpeed < 0.4 && target === 0) spinSpeed = 0
      spinAngle = (spinAngle + (spinSpeed * dt) / 1000) % 360
      if (dom_disc.value) dom_disc.value.style.transform = `rotate(${spinAngle}deg)`
      if (spinSpeed > 0 || isPlay.value) {
        spinRaf = window.requestAnimationFrame(spinTick)
      } else {
        spinRaf = 0
        spinLast = 0
      }
    }
    const kickSpin = () => {
      if (!spinRaf) spinRaf = window.requestAnimationFrame(spinTick)
    }
    watch(isPlay, kickSpin)

    const hide = () => {
      setShowPlayerDetail(false)
    }
    const handleContextMenu = () => {
      if (window.performance.now() - clickTime > 400) {
        clickTime = window.performance.now()
        return
      }
      clickTime = 0
      hide()
    }

    const hideComment = () => {
      setShowPlayComment(false)
    }

    const handleAfterEnter = () => {
      if (isFullscreen.value) registerAutoHideMounse()

      visibled.value = true
    }

    const handleAfterLeave = () => {
      setShowPlayLrcSelectContentLrc(false)
      hideComment(false)
      visibled.value = false

      unregisterAutoHideMounse()
    }

    watch(isFullscreen, isFullscreen => {
      (isFullscreen ? registerAutoHideMounse : unregisterAutoHideMounse)()
    })

    // 详情页打开时若正在播放，直接起转
    kickSpin()
    onBeforeUnmount(() => {
      if (spinRaf) {
        window.cancelAnimationFrame(spinRaf)
        spinRaf = 0
      }
    })

    return {
      appSetting,
      playMusicInfo,
      isShowPlayerDetail,
      isShowPlayComment,
      musicInfo,
      dom_disc,
      hide,
      handleContextMenu,
      hideComment,
      handleAfterEnter,
      handleAfterLeave,
      visibled,
      isFullscreen,
      fullscreenExit() {
        void setFullScreen(false).then((fullscreen) => {
          isFullscreen.value = fullscreen
        })
      },
      min() {
        minWindow()
      },
      max() {
        maxWindow()
      },
      close() {
        closeWindow()
      },
    }
  },
}
</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

@control-btn-width: @height-toolbar * .26;

.container {
  position: absolute;
  display: flex;
  flex-flow: column nowrap;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  background-color: var(--fmd-app-bg);
  z-index: 10;
  // -webkit-app-region: drag;
  overflow: hidden;
  border-radius: @radius-border;
  color: var(--color-font);
  // border-left: 12px solid var(--color-primary-alpha-900);
  -webkit-app-region: no-drag;
  contain: strict;

  box-sizing: border-box;

  * {
    box-sizing: border-box;
  }
}
.bg {
  position: absolute;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  // 与应用共用同一张场景图（见 core/ui/scene.ts），再叠主题色的氛围光；
  // 自定义图片主题没有场景，仍用自己的背景图
  background:
    radial-gradient(ellipse at 20% 18%, color-mix(in srgb, var(--fmd-aurora-a) 28%, transparent), transparent 46%),
    radial-gradient(ellipse at 82% 72%, color-mix(in srgb, var(--fmd-aurora-b) 24%, transparent), transparent 48%),
    var(--fmd-scene-image, none) center no-repeat,
    var(--background-image) var(--background-image-position) no-repeat;
  background-size: auto, auto, cover, var(--background-image-size);
  opacity: 1;
  z-index: -1;
  &:before {
    content: '';
    display: block;
    width: 100%;
    height: 100%;
    background-color: transparent;
  }
  // 上下压暗（亮色主题则是压亮），让封面信息、歌词和底栏读得稳
  &:after {
    position: absolute;
    left: 0;
    top: 0;
    content: '';
    display: block;
    width: 100%;
    height: 100%;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--fmd-app-bg) 58%, transparent) 0%,
      transparent 24%,
      transparent 66%,
      color-mix(in srgb, var(--fmd-app-bg) 76%, transparent) 100%
    );
  }
}
// .bg2 {
//   position: absolute;
//   width: 100%;
//   height: 100%;
//   top: 0;
//   left: 0;
//   z-index: -1;
//   background-color: rgba(255, 255, 255, .8);
// }

.main {
  flex: auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  margin: 0 42px;
  position: relative;

  &.showComment {
    :global {
      .left {
        flex-basis: 18%;
      }
      .lyricSelectContent {
        font-size: 14px;
      }
      .comment {
        opacity: 1;
        transform: scaleX(1);
      }
    }
    // 评论面板打开时右栏让位（原来是 LyricPlayer 根的 .right，现由包装层承担）
    .rightWrap {
      flex-basis: 30%;
    }
  }
}
.left {
  flex: 0 0 40%;
  display: flex;
  flex-flow: column nowrap;
  align-items: center;
  // 封面与信息在左半区垂直居中
  justify-content: center;
  padding: 13px;
  // 只在很远处才裁切：封面的投影要能越过栏边界，否则会留下一道竖向硬边
  overflow: clip;
  overflow-clip-margin: 96px;
  transition: flex-basis @transition-normal;
}

.info {
  display: flex;
  flex-flow: column nowrap;
  justify-content: flex-start;
  // 显式占满左栏：信息行移到歌词区后，封面不再有内容撑宽，避免百分比宽度循环塌缩
  width: 100%;
  max-width: min(380px, 100%);
  min-height: 0;
}
// 圆形封面：唱片式旋转（旋转器驱动匀速转动、暂停惯性滑停），声浪光环锚定其外沿
.coverBox {
  position: relative;
  width: 100%;
  max-width: 320px;
  aspect-ratio: 1;
}
.disc {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  will-change: transform;
}
.img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  box-shadow:
    0 0 0 1px rgb(255 255 255 / 0.14),
    0 22px 50px var(--fmd-shadow),
    0 0 46px rgb(0 0 0 / 0.4);
}
// 右栏：顶部歌曲信息行（QQ 音乐式）+ 歌词滚动区
.rightWrap {
  flex: 0 0 60%;
  min-width: 0;
  display: flex;
  flex-flow: column nowrap;
  transition: flex-basis @transition-normal;
  :global {
    .right {
      flex: auto;
      min-height: 0;
    }
  }
}
.trackHeader {
  flex: none;
  padding: 16px 24px 0;
  text-align: center;
  p {
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.01em;
    color: var(--fmd-foreground);
    overflow-wrap: break-word;
  }
  .singer {
    margin-left: 10px;
    font-size: 13px;
    font-weight: 400;
    color: var(--fmd-muted);
  }
}


.comment {
  position: absolute;
  right: 0;
  top: 0;
  width: 50%;
  height: 100%;
  opacity: 1;
  margin-left: 10px;
  transform: scaleX(0);
}


</style>
