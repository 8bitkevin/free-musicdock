import { SPLIT_CHAR } from '@common/constants'
import { getRepositories } from '../../v3'

const toDBDislikeInfo = (musicInfos: string[]): string[] => {
  const list: string[] = []
  for (const item of musicInfos) {
    if (!item.trim()) continue
    list.push(item)
  }
  return list
}

const initDislikeList = async(): Promise<FMD.Dislike.DislikeInfo> => {
  const dislikeInfo: FMD.Dislike.DislikeInfo = {
    // musicIds: new Set<string>(),
    names: new Set<string>(),
    singerNames: new Set<string>(),
    musicNames: new Set<string>(),
    rules: '',
  }
  const list: string[] = []
  for (const content of await getRepositories().dislikes.list()) {
    if (!content) continue
    let [name, singer] = content.split(SPLIT_CHAR.DISLIKE_NAME)
    if (name) {
      name = name.replaceAll(SPLIT_CHAR.DISLIKE_NAME, SPLIT_CHAR.DISLIKE_NAME_ALIAS).toLocaleLowerCase().trim()
      if (singer) {
        singer = singer.replaceAll(SPLIT_CHAR.DISLIKE_NAME, SPLIT_CHAR.DISLIKE_NAME_ALIAS).toLocaleLowerCase().trim()
        const rule = `${name}${SPLIT_CHAR.DISLIKE_NAME}${singer}`
        dislikeInfo.names.add(rule)
        list.push(rule)
      } else {
        dislikeInfo.musicNames.add(name)
        list.push(name)
      }
    } else if (singer) {
      singer = singer.replaceAll(SPLIT_CHAR.DISLIKE_NAME, SPLIT_CHAR.DISLIKE_NAME_ALIAS).toLocaleLowerCase().trim()
      dislikeInfo.singerNames.add(singer)
      list.push(`${SPLIT_CHAR.DISLIKE_NAME}${singer}`)
    }
  }

  dislikeInfo.rules = Array.from(new Set(list)).join('\n')

  return dislikeInfo
}

/**
 * 获取不喜欢列表信息
 * @returns 不喜欢列表信息
 */
export const getDislikeListInfo = (): Promise<FMD.Dislike.DislikeInfo> => {
  // if (!dislikeInfo) initDislikeList()
  return initDislikeList()
}


/**
 * 添加信息
 * @param lists 列表信息
 */
export const dislikeInfoAdd = async(lists: FMD.Dislike.DislikeMusicInfo[]) => {
  await getRepositories().dislikes.add(lists.map(info => `${info.name}${SPLIT_CHAR.DISLIKE_NAME}${info.singer}`))
}

/**
 * 覆盖列表信息
 * @param rules 规则信息
 */
export const dislikeInfoOverwrite = async(rules: string) => {
  await getRepositories().dislikes.replace(toDBDislikeInfo(rules.split('\n')))
}
