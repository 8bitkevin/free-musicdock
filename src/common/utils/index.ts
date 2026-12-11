// 纯工具方法（renderer / main 通用）。
// 进程/系统信息与日志等仅 Main 使用的能力见 @common/utils/node。

// https://stackoverflow.com/a/53387532
export function compareVer(currentVer: string, targetVer: string): -1 | 0 | 1 {
  // treat non-numerical characters as lower version
  // replacing them with a negative number based on charcode of each character
  const fix = (s: string) => `.${s.toLowerCase().charCodeAt(0) - 2147483647}.`

  const currentVerArr: Array<string | number> = ('' + currentVer).replace(/[^0-9.]/g, fix).split('.')
  const targetVerArr: Array<string | number> = ('' + targetVer).replace(/[^0-9.]/g, fix).split('.')
  let c = Math.max(currentVerArr.length, targetVerArr.length)
  for (let i = 0; i < c; i++) {
    // convert to integer the most efficient way
    const current = ~~(currentVerArr[i] ?? 0)
    const target = ~~(targetVerArr[i] ?? 0)
    currentVerArr[i] = current
    targetVerArr[i] = target
    if (current > target) return 1
    else if (current < target) return -1
  }
  return 0
}

export * from './common'
