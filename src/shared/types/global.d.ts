import type { FmdEnvApi } from '../app'
import type { FmdCodecApi } from '../codec'
import type { FmdDesktopApi } from '../desktop'
import type { FmdDownloadApi } from '../download'
import type { FmdFsApi } from '../fs'
import type { FmdHttpApi } from '../http'
import type { FmdIpcApi } from '../ipcBridge'
import type { FmdLibraryApi } from '../library'

declare global {
  const __APP_VERSION__: string

  interface Window {
    fmd: FmdHttpApi & FmdCodecApi & FmdFsApi & FmdLibraryApi & FmdDownloadApi & FmdEnvApi & FmdIpcApi & FmdDesktopApi
  }
}

export {}
