import registerLocalApi from './localApi'
import registerHttp from './http'
import registerCodec from './codec'
import registerFs from './fs'
import registerLibrary from './library'
import registerDownload from './download'
import registerDesktop from './desktop'
import registerUserApi from './userApi'
import registerWinMain from './winMain'
import registerHotKey from './hotKey'
import registerTray from './tray'
import registerAppMenu from './appMenu'
import registerWinLyric from './winLyric'
import registerCommonRenderers from './commonRenderers'
import registerDiagnostics from './diagnostics'
import registerWebDavSync from './webdavSync'

let isRegistered = false
export default () => {
  if (isRegistered) return
  registerLocalApi()
  registerHttp()
  registerCodec()
  registerFs()
  registerLibrary()
  registerDownload()
  registerDesktop()
  registerUserApi()
  registerCommonRenderers()
  registerWinMain()
  registerHotKey()
  registerTray()
  registerAppMenu()
  registerWinLyric()
  registerDiagnostics()
  registerWebDavSync()
  isRegistered = true
}
