/*!
 * @name Free MusicDock 本地取址源
 * @description 请求本机 127.0.0.1:3527 的取址服务，返回可播放地址
 * @version 1.0.0
 * @author Free MusicDock
 */
(function() {
  var fmd = globalThis.fmd
  var API = 'http://127.0.0.1:3527'
  var QUALITIES = ['128k', '320k', 'flac', 'flac24bit']

  function requestJson(url) {
    return new Promise(function(resolve, reject) {
      var finished = false
      var timer = setTimeout(function() {
        if (finished) return
        finished = true
        reject(new Error('本地取址服务超时'))
      }, 20000)
      fmd.request(url, { method: 'GET', timeout: 20000 }, function(err, resp) {
        if (finished) return
        finished = true
        clearTimeout(timer)
        if (err) return reject(err)
        if (!resp || resp.statusCode < 200 || resp.statusCode >= 300) {
          var message = ''
          try { message = JSON.parse(resp.body).message || '' } catch {}
          return reject(new Error(message || ('本地取址服务 HTTP ' + (resp ? resp.statusCode : '无响应'))))
        }
        try {
          resolve(typeof resp.body === 'string' ? JSON.parse(resp.body) : resp.body)
        } catch {
          reject(new Error('本地取址服务返回格式错误'))
        }
      })
    })
  }

  function getMusicUrl(info) {
    var music = info && info.musicInfo
    if (!music || !music.name) return Promise.reject(new Error('缺少歌曲信息'))
    var query = [
      'name=' + encodeURIComponent(music.name),
      'singer=' + encodeURIComponent(music.singer || ''),
      'quality=' + encodeURIComponent(info.type || '320k'),
      'source=' + encodeURIComponent(music.source || ''),
    ].join('&')
    return requestJson(API + '/url?' + query).then(function(data) {
      if (!data || !data.url) throw new Error('本地取址服务未返回地址')
      return data.url
    })
  }

  fmd.on(fmd.EVENT_NAMES.request, function(data) {
    if (data.action === 'musicUrl') return getMusicUrl(data.info)
    return Promise.reject(new Error('不支持的操作：' + data.action))
  })

  var sources = {}
  ;['kw', 'wy', 'tx', 'kg', 'mg'].forEach(function(source) {
    sources[source] = {
      name: source,
      type: 'music',
      actions: ['musicUrl'],
      qualitys: QUALITIES,
    }
  })
  fmd.send(fmd.EVENT_NAMES.inited, {
    openDevTools: false,
    sources: sources,
  })
})()
