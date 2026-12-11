import { REQUEST_SIGN_HEADER } from '@common/constants'

export const bHh = REQUEST_SIGN_HEADER

export const headers = {
  'User-Agent': 'free-music-dock request',
  [bHh]: [bHh],
}


export const timeout = 15000
