// 当前自定义源的权限与请求限额状态。

import { UserApiRequestLimiter, isHostAllowed } from '@shared/userApiPermissions'

export interface ActiveUserApiPermissions {
  id: string
  network: string[] | undefined
}

let active: ActiveUserApiPermissions | null = null

const limiter = new UserApiRequestLimiter(120, 60_000, 8)

export const setActiveUserApiPermissions = (permissions: ActiveUserApiPermissions) => {
  active = permissions
  limiter.reset()
}

export const clearActiveUserApiPermissions = () => {
  active = null
}

export const isHostPermitted = (hostname: string): boolean => {
  if (!active) return false
  return isHostAllowed(hostname, active.network)
}

export const acquireUserApiRequestSlot = () => limiter.acquire()
