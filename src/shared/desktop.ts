// 桌面能力（打开链接/目录、剪贴板）的共享契约。

export const DESKTOP_OPEN_URL_CHANNEL = 'fmd:desktop:open-url'
export const DESKTOP_OPEN_DIR_CHANNEL = 'fmd:desktop:open-dir'
export const DESKTOP_CLIPBOARD_WRITE_CHANNEL = 'fmd:desktop:clipboard-write'
export const DESKTOP_CLIPBOARD_READ_CHANNEL = 'fmd:desktop:clipboard-read'

export interface FmdDesktopApi {
  desktop: {
    openUrl: (url: string) => Promise<void>
    openDirInExplorer: (path: string) => Promise<void>
    clipboardWriteText: (text: string) => void
    clipboardReadText: () => string
  }
}
