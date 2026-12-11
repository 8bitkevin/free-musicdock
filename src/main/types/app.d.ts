 
// import { Event as WinMainEvent } from '@main/modules/winMain/event'
// import { Event as WinLyricEvent } from '@main/modules/winLyric/event'
import { type DislikeType, type AppType, type ListType } from '@main/event'
import { type DBSeriveTypes } from '@main/worker/utils'

interface Fmd {
  inited: boolean
  appSetting: FMD.AppSetting
  hotKey: {
    enable: boolean
    config: FMD.HotKeyConfigAll
    state: FMD.HotKeyState
  }
  /**
   * 是否跳过托盘退出
   */
  isSkipTrayQuit: boolean
  /**
   * main window 是否关闭
   */
  // mainWindowClosed: boolean
  event_app: AppType
  event_list: ListType
  event_dislike: DislikeType
  worker: {
    dbService: DBSeriveTypes
  }
  theme: FMD.ThemeSetting
  player_status: FMD.Player.Status
}

declare global {
  // declare module NodeJS {
  //   export interface Global {
  //     fmd: {
  //       app_event: {
  //         winMain: WinMainEvent
  //         winLyric: WinLyricEvent
  //       }
  //     }
  //   }
  // }

  // var isDev: boolean
  var envParams: FMD.EnvParams
  var staticPath: string
  var fmdDataPath: string
  var fmd: Fmd
  var appWorder: AppWorder
}


