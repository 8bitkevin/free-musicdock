import { apiSource, qualityList, userApi } from '@renderer/store'
import { appSetting, setApiSource } from '@renderer/store/setting'
import { setUserApi as setUserApiAction } from '@renderer/utils/ipc'
import musicSdk from '@renderer/utils/musicSdk'
import apiSourceInfo from '@renderer/utils/musicSdk/api-source-info'

/**
 * 当前是否配置了可用于取流（播放）的音源。
 * 内置音源 API 已按上游策略移除，需导入自定义音源后可用。
 */
export const hasUsableMusicSource = (): boolean => {
  const id = apiSource.value
  if (!id) return false
  if (/^user_api/.test(id)) {
    if (!userApi.status) return false
    const apis = userApi.apis as unknown as Record<string, { getMusicUrl?: unknown } | undefined>
    return Object.values(apis).some(api => typeof api?.getMusicUrl == 'function')
  }
  return apiSourceInfo.some(api => api.id === id && !api.disabled)
}

let prevId = ''
export const setUserApi = async(apiId: string) => {
  if (prevId == apiId) return
  prevId = apiId
  if (window.fmdRuntime.apiInitPromise[1]) {
    window.fmdRuntime.apiInitPromise[0] = new Promise<boolean>(resolve => {
      window.fmdRuntime.apiInitPromise[1] = false
      window.fmdRuntime.apiInitPromise[2] = (result: boolean) => {
        window.fmdRuntime.apiInitPromise[1] = true
        resolve(result)
      }
    })
  }

  if (/^user_api/.test(apiId)) {
    qualityList.value = {}
    userApi.status = false
    userApi.message = 'initing'

    await setUserApiAction(apiId).then(() => {
      if (prevId != apiId) return
      apiSource.value = apiId
    }).catch(err => {
      if (prevId != apiId) return
      if (!window.fmdRuntime.apiInitPromise[1]) window.fmdRuntime.apiInitPromise[2](false)
      let api = apiSourceInfo.find(api => !api.disabled)
      if (!api) return
      apiSource.value = api.id
      if (api.id != appSetting['common.apiSource']) setApiSource(api.id)
    })
  } else {
    // @ts-expect-error
    qualityList.value = musicSdk.supportQuality[apiId] ?? {}
    apiSource.value = apiId
    void setUserApiAction(apiId)
    if (!window.fmdRuntime.apiInitPromise[1]) window.fmdRuntime.apiInitPromise[2](true)
  }

  if (prevId != apiId) return
  if (apiId != appSetting['common.apiSource']) setApiSource(apiId)
}
