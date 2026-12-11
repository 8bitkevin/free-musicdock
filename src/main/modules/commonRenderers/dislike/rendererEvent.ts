import { mainHandle } from '@common/mainIpc'
import { DISLIKE_EVENT_NAME } from '@common/ipcNames'

// 列表操作事件（公共，只注册一次）
export default () => {
  mainHandle<FMD.Dislike.DislikeInfo>(DISLIKE_EVENT_NAME.get_dislike_music_infos, async() => {
    return global.fmd.worker.dbService.getDislikeListInfo()
  })
  mainHandle<FMD.Dislike.DislikeMusicInfo[]>(DISLIKE_EVENT_NAME.add_dislike_music_infos, async({ params: listData }) => {
    await global.fmd.event_dislike.dislike_music_add(listData, false)
  })
  mainHandle<FMD.Dislike.DislikeRules>(DISLIKE_EVENT_NAME.overwrite_dislike_music_infos, async({ params: rules }) => {
    await global.fmd.event_dislike.dislike_data_overwrite(rules, false)
  })
  mainHandle(DISLIKE_EVENT_NAME.clear_dislike_music_infos, async() => {
    await global.fmd.event_dislike.dislike_music_clear(false)
  })
}
