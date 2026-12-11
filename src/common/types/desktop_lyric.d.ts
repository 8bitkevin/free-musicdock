declare namespace FMD {
  namespace DesktopLyric {
    interface Config {
      'desktopLyric.enable': FMD.AppSetting['desktopLyric.enable']
      'desktopLyric.isLock': FMD.AppSetting['desktopLyric.isLock']
      'desktopLyric.isAlwaysOnTop': FMD.AppSetting['desktopLyric.isAlwaysOnTop']
      'desktopLyric.isAlwaysOnTopLoop': FMD.AppSetting['desktopLyric.isAlwaysOnTopLoop']
      'desktopLyric.isShowTaskbar': FMD.AppSetting['desktopLyric.isShowTaskbar']
      'desktopLyric.pauseHide': FMD.AppSetting['desktopLyric.pauseHide']
      'desktopLyric.audioVisualization': FMD.AppSetting['desktopLyric.audioVisualization']
      'desktopLyric.width': FMD.AppSetting['desktopLyric.width']
      'desktopLyric.height': FMD.AppSetting['desktopLyric.height']
      'desktopLyric.x': FMD.AppSetting['desktopLyric.x']
      'desktopLyric.y': FMD.AppSetting['desktopLyric.y']
      'desktopLyric.isLockScreen': FMD.AppSetting['desktopLyric.isLockScreen']
      'desktopLyric.isDelayScroll': FMD.AppSetting['desktopLyric.isDelayScroll']
      'desktopLyric.scrollAlign': FMD.AppSetting['desktopLyric.scrollAlign']
      'desktopLyric.isHoverHide': FMD.AppSetting['desktopLyric.isHoverHide']
      'desktopLyric.direction': FMD.AppSetting['desktopLyric.direction']
      'desktopLyric.style.align': FMD.AppSetting['desktopLyric.style.align']
      'desktopLyric.style.font': FMD.AppSetting['desktopLyric.style.font']
      'desktopLyric.style.fontSize': FMD.AppSetting['desktopLyric.style.fontSize']
      'desktopLyric.style.lineGap': FMD.AppSetting['desktopLyric.style.lineGap']
      'desktopLyric.style.lyricUnplayColor': FMD.AppSetting['desktopLyric.style.lyricUnplayColor']
      'desktopLyric.style.lyricPlayedColor': FMD.AppSetting['desktopLyric.style.lyricPlayedColor']
      'desktopLyric.style.lyricShadowColor': FMD.AppSetting['desktopLyric.style.lyricShadowColor']
      // 'desktopLyric.style.fontWeight': FMD.AppSetting['desktopLyric.style.fontWeight']
      'desktopLyric.style.opacity': FMD.AppSetting['desktopLyric.style.opacity']
      'desktopLyric.style.ellipsis': FMD.AppSetting['desktopLyric.style.ellipsis']
      'desktopLyric.style.isFontWeightFont': FMD.AppSetting['desktopLyric.style.isFontWeightFont']
      'desktopLyric.style.isFontWeightLine': FMD.AppSetting['desktopLyric.style.isFontWeightLine']
      'desktopLyric.style.isFontWeightExtended': FMD.AppSetting['desktopLyric.style.isFontWeightExtended']
      'desktopLyric.style.isZoomActiveLrc': FMD.AppSetting['desktopLyric.style.isZoomActiveLrc']
      'common.langId': FMD.AppSetting['common.langId']
      'player.isShowLyricTranslation': FMD.AppSetting['player.isShowLyricTranslation']
      'player.isShowLyricRoma': FMD.AppSetting['player.isShowLyricRoma']
      'player.isSwapLyricTranslationAndRoma': FMD.AppSetting['player.isSwapLyricTranslationAndRoma']
      'player.isPlayFmdlrc': FMD.AppSetting['player.isPlayFmdlrc']
      'player.playbackRate': FMD.AppSetting['player.playbackRate']
    }

    type WinMainActions = 'get_info' | 'get_status' | 'get_analyser_data_array'

    interface LyricActionBase <A> {
      action: A
    }
    interface LyricActionData<A, D> extends LyricActionBase<A> {
      data: D
    }
    type LyricAction<A, D = undefined> = D extends undefined ? LyricActionBase<A> : LyricActionData<A, D>

    type LyricActions = LyricAction<'set_info', {
      id: string | null
      singer: string
      name: string
      album: string
      lrc: string | null
      tlrc: string | null
      rlrc: string | null
      fmdlrc: string | null
      // pic: string | null
      isPlay: boolean
      line: number
      played_time: number
    }>
    | LyricAction<'set_status', {
      isPlay: boolean
      line: number
      played_time: number
    }>
    | LyricAction<'set_lyric', {
      lrc: string | null
      tlrc: string | null
      rlrc: string | null
      fmdlrc: string | null
    }>
    | LyricAction<'set_offset', number>
    | LyricAction<'set_playbackRate', number>
    | LyricAction<'set_play', number>
    | LyricAction<'set_pause'>
    | LyricAction<'set_stop'>
    | LyricAction<'send_analyser_data_array', Uint8Array>


    interface NewBounds {
      x: number
      y: number
      w: number
      h: number
    }
  }
}
