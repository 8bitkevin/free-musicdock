// Main 侧默认设置：在这里补齐平台与本地保存路径等 Node 相关信息。

import os from 'node:os'
import path from 'node:path'
import { createDefaultSetting } from '@common/defaultSetting'

const defaultSetting = createDefaultSetting({
  isMac: process.platform === 'darwin',
  isWin: process.platform === 'win32',
  savePath: path.join(os.homedir(), 'Desktop'),
})

export default defaultSetting
