import { mainHandle } from '@common/mainIpc'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import {
  startServer,
  stopServer,
  getStatus,
  regenerateTokens,
  revokeTokens,
} from '@main/modules/openApi'


export default () => {
  mainHandle<FMD.OpenAPI.Actions, FMD.OpenAPI.Status>(WIN_MAIN_RENDERER_EVENT_NAME.open_api_action, async({ params: data }) => {
    switch (data.action) {
      case 'enable':
        return data.data.enable
          ? await startServer(parseInt(data.data.port), data.data.bindLan, {
            control: data.data.token,
            read: data.data.readToken,
          })
          : await stopServer()
      case 'regenerate':
        return regenerateTokens()
      case 'revoke':
        return revokeTokens()
      case 'status':
      default:
        return getStatus()
    }
  })
}
