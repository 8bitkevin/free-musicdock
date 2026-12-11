const { afterPack } = require('./deps')

const fs = require('fs').promises
const path = require('path')

// 本地取流服务连同依赖复制到 resources 下：electron-builder 的 extraResources
// 会跳过 node_modules，这里手动复制，保证打包后主进程能直接拉起服务。
const copyLocalApi = async(context) => {
  const { appOutDir, electronPlatformName } = context
  const resourcesDir = electronPlatformName === 'darwin'
    ? path.join(appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(appOutDir, 'resources')
  await fs.cp(path.join(__dirname, '../tools/local-music-api'), path.join(resourcesDir, 'local-music-api'), {
    recursive: true,
    filter: source => !source.endsWith('.DS_Store') && !source.endsWith('package-lock.json'),
  })
}

// https://github.com/electron-userland/electron-builder/issues/4630
// https://github.com/electron-userland/electron-builder/issues/4630#issuecomment-782020139

module.exports = async(context) => {
  await afterPack()
  await copyLocalApi(context)
  const { electronPlatformName, appOutDir } = context
  if (electronPlatformName !== 'darwin') return
  const {
    productFilename,
    info: {
      _metadata: { macLanguagesInfoPlistStrings },
    },
  } = context.packager.appInfo

  const resPath = `${appOutDir}/${productFilename}.app/Contents/Resources`

  // 创建APP语言包文件
  return Promise.all(
    Object.entries(macLanguagesInfoPlistStrings).map(([lang, config]) => {
      let infos = Object.entries(config).map(([k, v]) => `"${k}" = "${v}";`).join('\n')
      return fs.writeFile(`${resPath}/${lang}.lproj/InfoPlist.strings`, infos)
    }),
  )
}
