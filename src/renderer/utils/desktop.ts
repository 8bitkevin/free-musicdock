// 渲染层桌面能力适配层：替换原 @common/utils/electron 的渲染层引用。

export const openUrl = (url: string): Promise<void> => window.fmd.desktop.openUrl(url)

export const openDirInExplorer = (path: string): Promise<void> => window.fmd.desktop.openDirInExplorer(path)

export const clipboardWriteText = (text: string): void => {
  window.fmd.desktop.clipboardWriteText(text)
}

export const clipboardReadText = (): string => window.fmd.desktop.clipboardReadText()
