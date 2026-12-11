import { ref, shallowReactive } from '@common/utils/vueTools'


export const searchText = ref('')

export type onlineSource = FMD.OnlineSource


export const historyList = shallowReactive<string[]>([])
