import { requestMsg } from '../../message'

const getErrorMessage = (body, statusCode) => {
  if (body && typeof body === 'object') {
    if (body.message) return body.message
    if (body.error) return body.error
  }
  return statusCode ? `本地取流服务返回 HTTP ${statusCode}` : requestMsg.fail
}

const parseBody = body => {
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

export default {
  getMusicUrl(songInfo, type) {
    let settled = false
    let rejectRequest
    const handle = window.fmd.localApi.request({
      op: 'url',
      name: songInfo.name || '',
      singer: songInfo.singer || '',
      quality: type || '320k',
      source: songInfo.source || '',
    })
    const requestObj = {
      promise: new Promise((resolve, reject) => {
        rejectRequest = reject
        handle.promise.then(result => {
          if (settled) return
          settled = true
          if (!result.ok) {
            const error = new Error(result.error.message)
            error.code = result.error.code
            reject(error)
            return
          }
          const body = parseBody(result.response.body)
          const statusCode = result.response.statusCode
          if (statusCode === 200 && body && body.url) {
            resolve({ type: body.quality || type, url: body.url })
            return
          }
          reject(new Error(getErrorMessage(body, statusCode)))
        }).catch(reject)
      }),
      cancelHttp() {
        if (settled) return
        settled = true
        handle.abort()
        rejectRequest(new Error(requestMsg.cancelRequest))
      },
    }
    requestObj.abort = requestObj.cancelHttp
    requestObj.promise = requestObj.promise.catch(error => {
      if (/ECONNREFUSED|connect|fetch failed|LOCAL_API_UNAVAILABLE/i.test(error?.message ?? error?.code ?? '')) {
        throw new Error('本地取流服务不可用，请稍后重试或查看诊断信息')
      }
      throw error
    })
    return requestObj
  },
}
