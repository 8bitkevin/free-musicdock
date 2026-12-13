/**
 *
 * @param {string} text
 * @returns
 */
export const parseChangelog = async(text) => {
  const versions = []
  const lines = text.split(/\r\n|\r|\n/)
  let currentVersion = null
  let currentDate = null
  let currentDesc = ''

  for (const line of lines) {
    // 兼容两种标题：`## [0.2.0](compare-url) - 2026-12-13` 与手写的 `## 0.1.0`（无日期）
    const versionMatch = line.match(/^\s*##\s+\[?(\d+\.\d+\.\d+)\]?/)
    if (versionMatch) {
      if (currentVersion) {
        versions.push({
          version: currentVersion,
          date: currentDate,
          desc: currentDesc.trim(),
        })
      }
      currentVersion = versionMatch[1]
      currentDate = line.match(/(\d{4}-\d{2}-\d{2})\s*$/)?.[1] ?? null
      currentDesc = ''
    } else {
      currentDesc += `${line}\n`
    }
  }

  if (currentVersion) {
    versions.push({
      version: currentVersion,
      date: currentDate,
      desc: currentDesc.trim(),
    })
  }

  return versions
}
