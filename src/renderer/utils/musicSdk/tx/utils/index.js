
import { httpFetch } from '../../../request'
import { requestMsg } from '../../../message'
import { zzcSign } from './crypto'

export const signRequest = async(data, signal) => {
  // console.log(data)
  const sign = await zzcSign(JSON.stringify(data))
  // console.log('sign', sign)
  if (signal?.aborted) throw new Error(requestMsg.cancelRequest)
  const requestObj = httpFetch(`https://u.y.qq.com/cgi-bin/musics.fcg?sign=${sign}`, {
    method: 'post',
    headers: {
      'User-Agent': 'QQMusic 14090508(android 12)',
    },
    body: data,
  })
  if (!signal) return requestObj.promise
  const onAbort = () => { requestObj.cancelHttp() }
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    return await requestObj.promise
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}
