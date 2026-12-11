import { onBeforeUnmount } from '@common/utils/vueTools'
import { useI18n } from '@renderer/plugins/i18n'
import { isPlay, musicInfo, playMusicInfo } from '@renderer/store/player/state'
import { setStop, isEmpty } from '@renderer/plugins/player'
import { playNext, setMusicUrl, setMusicUrlFromOtherSource } from '@renderer/core/player'
import { setAllStatus } from '@renderer/store/player/action'
import { appSetting } from '@renderer/store/setting'
import { getFallbackQuality, getPlayQuality } from '@renderer/core/music/utils'

const isOnlineMusic = (info: FMD.Music.MusicInfo | FMD.Download.ListItem): info is FMD.Music.MusicInfoOnline => !('progress' in info) && 'source' in info && info.source != 'local'

const SKIP_FALLBACK_TIMEOUT_MS = 8000
const MAX_CONSECUTIVE_FAILURES = 5

export default () => {
  const t = useI18n()
  let retryNum = 0
  let consecutiveFailures = 0
  let prevTimeoutId: string | null = null

  let loadingTimeout: NodeJS.Timeout | null = null
  let delayNextTimeout: NodeJS.Timeout | null = null
  let fallbackTimeout: NodeJS.Timeout | null = null

  const clearFallbackTimeout = () => {
    if (!fallbackTimeout) return
    clearTimeout(fallbackTimeout)
    fallbackTimeout = null
  }
  // 取地址请求可能长时间无响应，超时后强制推进兜底流程
  const scheduleFallbackTimeout = () => {
    clearFallbackTimeout()
    const expectedId = musicInfo.id
    fallbackTimeout = setTimeout(() => {
      fallbackTimeout = null
      if (window.fmdRuntime.isPlayedStop) return
      if (isPlay.value) return
      if (playMusicInfo.musicInfo?.id != expectedId) return
      retryNum = Math.max(retryNum, 1)
      handleError(2)
    }, SKIP_FALLBACK_TIMEOUT_MS)
  }
  const startLoadingTimeout = () => {
    // console.log('start load timeout')
    clearLoadingTimeout()
    loadingTimeout = setTimeout(() => {
      if (window.fmdRuntime.isPlayedStop) {
        prevTimeoutId = null
        setAllStatus('')
        return
      }

      // 如果加载超时，则尝试刷新URL
      if (prevTimeoutId == musicInfo.id) {
        prevTimeoutId = null
        void playNext(true)
      } else {
        prevTimeoutId = musicInfo.id
        if (playMusicInfo.musicInfo) setMusicUrl(playMusicInfo.musicInfo, true)
      }
    }, 25000)
  }
  const clearLoadingTimeout = () => {
    if (!loadingTimeout) return
    // console.log('clear load timeout')
    clearTimeout(loadingTimeout)
    loadingTimeout = null
  }

  const clearDelayNextTimeout = () => {
    // console.log(this.delayNextTimeout)
    if (!delayNextTimeout) return
    clearTimeout(delayNextTimeout)
    delayNextTimeout = null
  }
  const addDelayNextTimeout = () => {
    clearDelayNextTimeout()
    delayNextTimeout = setTimeout(() => {
      if (window.fmdRuntime.isPlayedStop) {
        setAllStatus('')
        return
      }
      void playNext(true)
    }, 5000)
  }

  const handleLoadstart = () => {
    if (window.fmdRuntime.isPlayedStop) return
    if (appSetting['player.autoSkipOnError']) startLoadingTimeout()
    setAllStatus(t('player__loading'))
  }

  const handleLoadeddata = () => {
    setAllStatus(t('player__loading'))
  }

  const handlePlaying = () => {
    clearFallbackTimeout()
    consecutiveFailures = 0
    setAllStatus('')
    clearLoadingTimeout()
  }

  const handleEmpied = () => {
    clearDelayNextTimeout()
    clearLoadingTimeout()
  }

  const handleWating = () => {
    setAllStatus(t('player__buffering'))
  }

  const skipOnError = () => {
    clearFallbackTimeout()
    if (!appSetting['player.autoSkipOnError']) return
    // 连续失败过多时停止自动切歌，避免在平台限流或整张列表不可用时无限请求。
    consecutiveFailures += 1
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      clearDelayNextTimeout()
      clearLoadingTimeout()
      window.fmdRuntime.isPlayedStop = true
      setStop()
      setAllStatus(t('player__error_too_many'))
      return
    }
    if (document.hidden) {
      console.warn('error skip to next')
      void playNext(true)
    } else {
      setAllStatus(t('player__error'))
      setTimeout(addDelayNextTimeout)
    }
  }

  const handleError = (errCode?: number) => {
    if (!musicInfo.id) return
    clearLoadingTimeout()
    if (window.fmdRuntime.isPlayedStop) return
    if (!isEmpty()) setStop()
    const current = playMusicInfo.musicInfo
    if (current && errCode !== 1) {
      // 1. 先刷新同一个地址，排除临时网络问题
      if (retryNum === 0) {
        retryNum++
        setMusicUrl(current, true)
        setAllStatus(t('player__refresh_url'))
        scheduleFallbackTimeout()
        return
      }
      // 2. 仍然失败则降级音质重取
      if (retryNum === 1 && isOnlineMusic(current)) {
        const fallbackQuality = getFallbackQuality(current, getPlayQuality(appSetting['player.playQuality'], current))
        if (fallbackQuality) {
          retryNum++
          setMusicUrl(current, true, fallbackQuality)
          setAllStatus(t('player__refresh_url'))
          scheduleFallbackTimeout()
          return
        }
      }
      // 3. 再失败则尝试同曲换平台（限时，避免长时间卡在搜索）
      if (retryNum <= 2 && isOnlineMusic(current)) {
        retryNum = 3
        clearFallbackTimeout()
        setAllStatus(t('toggle_source_try'))
        let aborted = false
        const isStillCurrent = () => playMusicInfo.musicInfo?.id == current.id
        const fallback = setMusicUrlFromOtherSource(current, () => aborted)
        const timer = setTimeout(() => {
          if (!isStillCurrent()) return
          aborted = true
          skipOnError()
        }, SKIP_FALLBACK_TIMEOUT_MS)
        void fallback.then((ok) => {
          clearTimeout(timer)
          if (!ok && isStillCurrent()) skipOnError()
        }).catch(() => {
          clearTimeout(timer)
          if (!aborted && isStillCurrent()) skipOnError()
        })
        return
      }
    }

    skipOnError()
  }

  const handleSetPlayInfo = () => {
    retryNum = 0
    prevTimeoutId = null
    clearFallbackTimeout()
    clearDelayNextTimeout()
    clearLoadingTimeout()
  }

  // const handlePlayedStop = () => {
  //   clearDelayNextTimeout()
  //   clearLoadingTimeout()
  // }


  window.app_event.on('playerLoadstart', handleLoadstart)
  window.app_event.on('playerLoadeddata', handleLoadeddata)
  window.app_event.on('playerPlaying', handlePlaying)
  window.app_event.on('playerWaiting', handleWating)
  window.app_event.on('playerEmptied', handleEmpied)
  window.app_event.on('playerError', handleError)
  window.app_event.on('musicToggled', handleSetPlayInfo)

  onBeforeUnmount(() => {
    clearFallbackTimeout()
    window.app_event.off('playerLoadstart', handleLoadstart)
    window.app_event.off('playerLoadeddata', handleLoadeddata)
    window.app_event.off('playerPlaying', handlePlaying)
    window.app_event.off('playerWaiting', handleWating)
    window.app_event.off('playerEmptied', handleEmpied)
    window.app_event.off('playerError', handleError)
    window.app_event.off('musicToggled', handleSetPlayInfo)
  })
}
