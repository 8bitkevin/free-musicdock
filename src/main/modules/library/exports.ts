// 歌单导出：由渲染层 worker 迁移到 Main，避免渲染进程直接写文件。

import { filterFileName } from '@common/utils/common'
import { joinPath, saveStrToFile } from '@common/utils/nodejs'
import type { LibraryList } from '@shared/library'

export const exportPlayListToText = async(savePath: string, lists: LibraryList[], isMerge: boolean) => {
  const iconv = (await import('iconv-lite')).default

  if (isMerge) {
    await saveStrToFile(savePath,
      iconv.encode(lists.map(l => l.list.map(m => `${m.name}  ${m.singer}  ${m.meta.albumName ?? ''}`).join('\n')).join('\n\n'), 'utf8', { addBOM: true }))
  } else {
    for (const list of lists) {
      await saveStrToFile(joinPath(savePath, `fmd_list_${filterFileName(list.name)}.txt`),
        iconv.encode(list.list.map(m => `${m.name}  ${m.singer}  ${m.meta.albumName ?? ''}`).join('\n'), 'utf8', { addBOM: true }))
    }
  }
}

export const exportPlayListToCSV = async(savePath: string, lists: LibraryList[], isMerge: boolean, header: string) => {
  const iconv = (await import('iconv-lite')).default

  const filterStr = (str: string) => {
    if (!str) return ''
    str = str.replace(/"/g, '""')
    if (str.includes(',')) str = `"${str}"`
    return str
  }

  if (isMerge) {
    await saveStrToFile(savePath, iconv.encode(header + lists.map(l => l.list.map(m => `${filterStr(m.name)},${filterStr(m.singer)},${filterStr(m.meta.albumName ?? '')}`).join('\n')).join('\n'), 'utf8', { addBOM: true }))
  } else {
    for (const list of lists) {
      await saveStrToFile(joinPath(savePath, `fmd_list_${filterFileName(list.name)}.csv`), iconv.encode(header + list.list.map(m => `${filterStr(m.name)},${filterStr(m.singer)},${filterStr(m.meta.albumName ?? '')}`).join('\n'), 'utf8', { addBOM: true }))
    }
  }
}
