import { httpFetch } from '../../request'
import { requestMsg } from '../../message'
import { timeout } from '../options'

const API = 'http://127.0.0.1:3527'

const getErrorMessage = (body, statusCode) => {
  if (body && typeof body === 'object') {
    if (body.message) return body.message
    if (body.error) return body.error
  }
  return statusCode ? `本地取流服务返回 HTTP ${statusCode}` : requestMsg.fail
}

export default {
  getMusicUrl(songInfo, type) {
    const params = new URLSearchParams({
      name: songInfo.name || '',
      singer: songInfo.singer || '',
      quality: type || '320k',
      source: songInfo.source || '',
    })
    const requestObj = httpFetch(`${API}/url?${params.toString()}`, {
      method: 'get',
      timeout: Math.max(timeout, 20_000),
    })
    requestObj.promise = requestObj.promise.then(({ statusCode, body }) => {
      if (statusCode == 200 && body && body.url) {
        return { type: body.quality || type, url: body.url }
      }
      return Promise.reject(new Error(getErrorMessage(body, statusCode)))
    }).catch(err => {
      if (/ECONNREFUSED|connect|fetch failed/i.test(err?.message ?? '')) {
        return Promise.reject(new Error('本地取流服务不可用，请确认 127.0.0.1:3527 已启动'))
      }
      return Promise.reject(err)
    })
    return requestObj
  },
}
