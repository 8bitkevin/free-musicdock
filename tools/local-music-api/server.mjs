import http from 'node:http'
import Meting from '@meting/core'

const HOST = '127.0.0.1'
const PORT = Number(process.env.FMD_API_PORT) || 3527
const QQ_COOKIE = process.env.FMD_QQ_COOKIE || ''

const QUALITY_MAP = {
  '128k': 'low',
  '320k': 'medium',
  flac: 'high',
  flac24bit: 'lossless',
}
const QUALITY_LADDER = ['flac24bit', 'flac', '320k', '128k']
const BR_MAP = {
  low: 128,
  medium: 320,
  high: 999,
  lossless: 999,
}
const PROVIDER_ORDER = ['kuwo', 'kugou']
const SOURCE_MAP = {
  kw: 'kuwo',
  wy: 'netease',
  tx: 'qq',
  kg: 'kugou',
  mg: 'migu',
}

const normalize = value => String(value || '')
  .toLowerCase()
  .replace(/[\s·・,，、&;；/\\|_\-()（）[\]【】'"]/g, '')

const withTimeout = (promise, ms, message = 'timeout') => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(message)), ms)
  promise.then(
    value => { clearTimeout(timer); resolve(value) },
    error => { clearTimeout(timer); reject(error) },
  )
})

const searchCache = new Map()
const SEARCH_CACHE_TTL = 10 * 60 * 1000

const fetchJson = async(url, options = {}) => {
  const response = await fetch(url, {
    ...options,
    headers: {
      'User-Agent': 'Mozilla/5.0',
      ...(options.headers || {}),
    },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const fetchText = async(url, options = {}) => {
  const response = await fetch(url, {
    ...options,
    headers: {
      'User-Agent': 'Mozilla/5.0',
      ...(options.headers || {}),
    },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

const parseKuwoJson = text => JSON.parse(text.replace(/('(?=(,\s*')))|('(?=:))|((?<=([:,]\s*))')|((?<={)')|('(?=}))/g, '"'))

const createMetingClient = site => {
  const client = new Meting(site)
  client.format(true)
  return client
}

const neteaseClient = createMetingClient('netease')
const tencentClient = createMetingClient('tencent')
if (QQ_COOKIE) tencentClient.cookie(QQ_COOKIE)

const toMetingSong = (song, source) => ({
  source,
  id: song.url_id || song.id,
  name: song.name,
  artist: Array.isArray(song.artist) ? song.artist.join(' / ') : song.artist,
  album: song.album || '',
  duration: song.duration || 0,
  extra: { ...song },
})

const metingProvider = (client, source) => ({
  async search(keyword) {
    const songs = JSON.parse(await client.search(keyword, { limit: 10 }))
    return songs.map(song => toMetingSong(song, source))
  },
  async getAudioUrl(song, quality) {
    const br = BR_MAP[quality] || 320
    const data = JSON.parse(await client.url(song.extra?.url_id || song.id, br))
    if (!data.url) throw new Error(`${source} audio url not found`)
    return { url: data.url, quality: data.br >= 900 ? 'flac' : data.br >= 300 ? '320k' : '128k' }
  },
})

const kuwoProvider = {
  async search(keyword) {
    const url = `http://search.kuwo.cn/r.s?all=${encodeURIComponent(keyword)}&ft=music&itemset=web_2013&client=kt&pn=0&rn=10&rformat=json&encoding=utf8`
    const data = parseKuwoJson(await fetchText(url, { headers: { Referer: 'http://www.kuwo.cn/' } }))
    return (data.abslist || []).map(item => ({
      source: 'kuwo',
      id: String(item.MUSICRID || '').replace('MUSIC_', ''),
      name: item.SONGNAME,
      artist: item.ARTIST,
      album: item.ALBUM,
      duration: Number(item.DURATION) || 0,
      extra: {},
    }))
  },
  async getAudioUrl(song) {
    const rid = song.id
    const text = await fetchText(`http://antiserver.kuwo.cn/anti.s?type=convert_url&format=mp3&response=url&rid=MUSIC_${rid}`)
    const url = text.trim()
    if (!/^https?:\/\//.test(url)) throw new Error('kuwo audio url not found')
    return { url, quality: '128k' }
  },
}

const kugouProvider = {
  async search(keyword) {
    const query = new URLSearchParams({
      keyword,
      page: '1',
      pagesize: '10',
      platform: 'WebFilter',
      userid: '0',
      clientver: '2000',
      iscorrection: '1',
      privilege_filter: '0',
      filter: '10',
    })
    const data = await fetchJson(`https://songsearch.kugou.com/song_search_v2?${query}`, {
      headers: { Referer: 'https://www.kugou.com/' },
    })
    return (data.data?.lists || []).map(item => ({
      source: 'kugou',
      id: item.FileHash,
      name: item.SongName,
      artist: item.SingerName || '',
      album: item.AlbumName || '',
      duration: item.Duration || 0,
      extra: {
        hash: item.FileHash,
        hq_hash: item.HQFileHash,
        sq_hash: item.SQFileHash,
        privilege: item.Privilege,
      },
    }))
  },
  async getAudioUrl(song, quality) {
    const hashes = quality === 'low'
      ? [song.extra?.hash]
      : quality === 'medium'
        ? [song.extra?.hq_hash, song.extra?.hash]
        : [song.extra?.sq_hash, song.extra?.hq_hash, song.extra?.hash]
    for (const hash of hashes.filter(Boolean)) {
      const data = await fetchJson(`https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${hash}`)
      if (data.url) {
        return {
          url: data.url,
          quality: data.bitRate >= 900 ? 'flac' : data.bitRate >= 300 ? '320k' : '128k',
        }
      }
    }
    throw new Error('kugou audio url not found')
  },
}

const providers = {
  kuwo: kuwoProvider,
  netease: metingProvider(neteaseClient, 'netease'),
  kugou: kugouProvider,
  qq: metingProvider(tencentClient, 'qq'),
}

const providerHealth = {
  kuwo: { id: 'kuwo', name: '酷我', status: 'unknown', message: '' },
  netease: { id: 'netease', name: '网易云', status: 'unknown', message: '' },
  kugou: { id: 'kugou', name: '酷狗', status: 'unknown', message: '' },
  qq: {
    id: 'qq',
    name: 'QQ 音乐',
    status: QQ_COOKIE ? 'unknown' : 'disabled',
    message: QQ_COOKIE ? '' : '未配置 FMD_QQ_COOKIE，无法原生取流',
  },
  migu: { id: 'migu', name: '咪咕', status: 'disabled', message: '当前无可用接口，自动回退' },
}
const markProvider = (id, status, message = '') => {
  providerHealth[id] = {
    ...providerHealth[id],
    id,
    status,
    message,
    checkedAt: new Date().toISOString(),
  }
}

const searchProvider = async(provider, keyword) => {
  const key = `${provider}:${keyword}`
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) return cached.songs
  const songs = await withTimeout(providers[provider].search(keyword), 12000, '搜索超时')
  const list = Array.isArray(songs) ? songs : []
  searchCache.set(key, { at: Date.now(), songs: list })
  if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value)
  return list
}

const scoreSong = (song, name, singer) => {
  const target = normalize(name)
  const title = normalize(song.name)
  let score = 0
  if (title && target) {
    if (title === target) score += 100
    else if (title.includes(target) || target.includes(title)) score += 60
  }
  const artist = normalize(Array.isArray(song.artist) ? song.artist.join(' ') : song.artist)
  const singers = normalize(singer).split(/[&,，、/;；]/).filter(Boolean)
  if (singers.length) {
    if (singers.some(item => artist.includes(item))) score += 40
    else score -= 50
  }
  return score
}

const pickCandidates = (songs, name, singer, limit = 5) => songs
  .map(song => ({ song, score: scoreSong(song, name, singer) }))
  .filter(item => item.score >= 60)
  .sort((a, b) => b.score - a.score)
  .slice(0, limit)

// 平台有时会返回“地址存在但内容不是音频”，这里实际探测一次。
const isPlayable = async(url) => {
  try {
    const response = await fetch(url, {
      headers: { Range: 'bytes=0-1023' },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    })
    if (response.status !== 200 && response.status !== 206) return false
    const type = (response.headers.get('content-type') || '').toLowerCase()
    if (!type) return false
    if (type.includes('json') || type.includes('html') || type.includes('xml')) return false
    return type.startsWith('audio/') || type.includes('octet-stream') || type.includes('mpegurl')
  } catch {
    return false
  }
}

const normalizeAudioUrl = async(url) => {
  if (await isPlayable(url)) return url
  if (url.startsWith('http:')) {
    const httpsUrl = `https:${url.slice(5)}`
    if (await isPlayable(httpsUrl)) return httpsUrl
  }
  return null
}

const resolveFromProvider = async(provider, keyword, name, singer, qualityKey) => {
  let songs
  try {
    songs = await searchProvider(provider, keyword)
    markProvider(provider, 'ok')
  } catch (error) {
    markProvider(provider, 'error', error.message)
    console.error(`[search] ${provider} ${keyword} -> ${error.message}`)
    return null
  }
  const candidates = pickCandidates(songs, name, singer)
  if (!candidates.length) {
    markProvider(provider, 'ok', 'no matching song')
    return null
  }

  let lastError = ''
  const baseStart = provider === 'kuwo' ? QUALITY_LADDER.indexOf('128k') : 0
  for (const candidate of candidates) {
    const start = Math.max(baseStart, QUALITY_LADDER.indexOf(qualityKey))
    for (let index = start; index < QUALITY_LADDER.length; index++) {
      const currentQuality = QUALITY_LADDER[index]
      try {
        const result = await withTimeout(
          providers[provider].getAudioUrl(candidate.song, QUALITY_MAP[currentQuality]),
          12000,
          '取址超时',
        )
        if (!result) {
          lastError = 'no url'
          continue
        }
        const rawUrl = typeof result === 'string' ? result : result.url
        const actualQuality = typeof result === 'string' ? currentQuality : (result.quality || currentQuality)
        if (!rawUrl) {
          lastError = 'no url'
          continue
        }
        const audioUrl = await normalizeAudioUrl(String(rawUrl))
        if (audioUrl) {
          markProvider(provider, 'ok')
          return { audioUrl, quality: actualQuality, score: candidate.score, song: candidate.song }
        }
        lastError = 'url not playable'
      } catch (error) {
        lastError = error.message
        console.error(`[url] ${provider}/${currentQuality} ${candidate.song.name} -> ${error.message}`)
      }
    }
  }
  markProvider(provider, 'error', lastError || 'no playable url')
  return null
}

const sendJson = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

const server = http.createServer(async(req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || HOST}`)
  if (url.pathname === '/health') {
    return sendJson(res, 200, {
      ok: true,
      port: PORT,
      providers: Object.values(providerHealth),
      fallback: PROVIDER_ORDER,
    })
  }
  if (url.pathname !== '/url') return sendJson(res, 404, { error: 'not_found' })

  const name = (url.searchParams.get('name') || '').trim()
  const singer = (url.searchParams.get('singer') || '').trim()
  if (!name) return sendJson(res, 400, { error: 'missing_name' })

  const qualityKey = (url.searchParams.get('quality') || '320k').toLowerCase()
  const source = (url.searchParams.get('source') || '').toLowerCase()
  const started = Date.now()
  const keyword = [name, singer].filter(Boolean).join(' ')
  const preferred = SOURCE_MAP[source] || ''
  const order = [...new Set([preferred, ...PROVIDER_ORDER].filter(id => id && providers[id]))]
    .filter(id => providerHealth[id]?.status !== 'disabled' && providerHealth[id]?.status !== 'missing')

  for (const provider of order) {
    if (!providers[provider]) continue
    const found = await resolveFromProvider(provider, keyword, name, singer, qualityKey)
    if (!found) continue
    console.log(`[ok] ${name} - ${singer} -> ${provider}/${found.quality} ${Date.now() - started}ms`)
    return sendJson(res, 200, {
      url: found.audioUrl,
      provider,
      quality: found.quality,
      score: found.score,
      elapsed: Date.now() - started,
      song: {
        id: found.song.id,
        name: found.song.name,
        artist: found.song.artist,
        album: found.song.album,
      },
    })
  }

  console.error(`[fail] ${name} - ${singer} -> 无可用地址`)
  return sendJson(res, 404, { error: 'not_found', message: '未找到可用音频' })
})

const probeProviders = async() => {
  const probes = {
    kuwo: ['演员', '薛之谦'],
    netease: ['演员', '薛之谦'],
    kugou: ['演员', '薛之谦'],
    ...(QQ_COOKIE ? { qq: ['演员', '薛之谦'] } : {}),
  }
  await Promise.all(Object.entries(probes).map(async([id, [name, singer]]) => {
    if (!providers[id]) return
    await resolveFromProvider(id, `${name} ${singer}`, name, singer, '320k')
  }))
}

server.listen(PORT, HOST, () => {
  console.log(`Free MusicDock 本地取址服务已启动：http://${HOST}:${PORT}`)
  console.log('接口：GET /url?name=歌曲名&singer=歌手&quality=320k&source=kw')
  console.log('QQ 原生取流：设置 FMD_QQ_COOKIE 环境变量后启用')
  void probeProviders()
})
