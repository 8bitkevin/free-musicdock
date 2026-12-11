const fs = require('fs')
const path = require('path')
const bindingFilePath = path.join(__dirname, '../node_modules/better-sqlite3/binding.gyp')
const bindingBakFilePath = path.join(__dirname, '../node_modules/better-sqlite3/binding.gyp.bak')
exports.beforePack = async() => {
  if (!fs.existsSync(bindingFilePath)) return
  fs.renameSync(bindingFilePath, bindingBakFilePath)
  // try {
  //   fs.writeFileSync(
  //     bindingFilePath,
  //     fs.readFileSync(bindingFilePath, 'utf-8').replace('\'force_build%\': 0,', '\'force_build%\': 1,'),
  //   )
  // } catch (error) {
  //   console.error(error)
  // }
}
exports.afterPack = async() => {
  if (fs.existsSync(bindingFilePath)) return
  fs.renameSync(bindingBakFilePath, bindingFilePath)
  // try {
  //   fs.writeFileSync(
  //     bindingFilePath,
  //     fs.readFileSync(bindingFilePath, 'utf-8').replace('\'force_build%\': 1,', '\'force_build%\': 0,'),
  //   )
  // } catch (error) {
  //   console.error(error)
  // }
}


const replaceSqliteLib = async(arch) => {
  // console.log(await fs.readdir(path.join(context.appOutDir, './resources/')))
  // if (context.electronPlatformName != 'linux' || context.arch != Arch.arm64) return
  console.log('replace sqlite lib...')
  const bundledPath = path.join(__dirname, `./lib/better_sqlite3_${process.platform}-${arch}.node`)
  const prebuildPath = path.join(__dirname, `../node_modules/better-sqlite3/prebuilds/${process.platform}-${arch}.node`)
  const filePath = [prebuildPath, bundledPath].find(file => fs.existsSync(file))
  if (!filePath) {
    console.warn(`better-sqlite3 binary not found for ${process.platform}-${arch}, skip replace`)
    return
  }
  console.log(filePath)
  const targetPath = path.join(__dirname, '../node_modules/better-sqlite3/build/Release/better_sqlite3.node')
  await fs.promises.mkdir(path.dirname(targetPath), { recursive: true })
  const data = await fs.promises.readFile(filePath)
  await fs.promises.writeFile(targetPath, data)
}
exports.copyLib = async(arch = process.arch, replaceLocal = false) => {
  if (process.platform === 'linux' || replaceLocal) {
    await replaceSqliteLib(arch)
    return
  }
  const libPath = path.join(__dirname, `../node_modules/better-sqlite3/prebuilds/${process.platform}-${arch}.node`)
  if (!fs.existsSync(libPath)) {
    console.error(`Better-sqlite3 prebuild not found for ${process.platform}-${arch}`)
    return
  }
  const targetPath = path.join(__dirname, '../node_modules/better-sqlite3/build/Release/better_sqlite3.node')
  await fs.promises.cp(libPath, targetPath, { recursive: true, force: true })
}
