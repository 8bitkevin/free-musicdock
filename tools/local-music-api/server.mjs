import http from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HOST = '127.0.0.1'
const PORT = Number(process.env.FMD_API_PORT) || 3527

// web-music-api 只导出入口，这里通过入口文件定位内部 provider，
// 以便直接拿到可播放 URL，而不是把整首歌下载成 Blob。
const pkgEntry = fileURLToPath(import.meta.resolve('web-music-api'))
const srcDir = path.dirname(pkgEntry)
const { createHttp } = await import(pathToFileURL(path.join(srcDir, 'http.js')).href)
const { createProviders } = await import(pathToFileURL(path.join(srcDir, 'providers', 'index.js')).href)
const providers = createProviders(createHttp(globalThis.fetch))

const NETEASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0',
  Referer: 'https://music.163.com/',
  Cookie: 'os=pc; appver=2.9.7; channel=netease;',
}
const NETEASE_BR = {
  low: 128000,
  medium: 320000,
  high: 999000,
  lossless: 999000,
}

// web-music-api 的网易搜索走 linux/forward，当前会 403；
// 这里改用公开的 cloudsearch 接口，再用 player/url 取流。
if (providers.netease) {
  providers.netease.search = async keyword => {
    const form = new URLSearchParams({
      s: keyword,
      type: '1',
      limit: '20',
      offset: '0',
    })
    const res = await fetch('https://music.163.com/api/cloudsearch/pc', {
      method: 'POST',
      headers: {
        ...NETEASE_HEADERS,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    })
    if (!res.ok) throw new Error(`netease search HTTP ${res.status}`)
    const data = await res.json()
    return (data.result?.songs || []).map(item => ({
      source: 'netease',
      id: String(item.id),
      name: item.name,
      artist: (item.ar || item.artists || []).map(artist => artist.name).join(' / '),
      album: item.al?.name || item.album?.name || '',
      duration: Math.floor(Number(item.dt || item.duration || 0) / 1000),
      extra: { song_id: String(item.id) },
    }))
  }

  providers.netease.getAudioUrl = async(song, quality) => {
    const id = song.id || song.extra?.song_id
    const br = NETEASE_BR[quality] || 320000
    const res = await fetch(`https://music.163.com/api/song/enhance/player/url?ids=[${id}]&br=${br}`, {
      headers: NETEASE_HEADERS,
    })
    if (!res.ok) throw new Error(`netease url HTTP ${res.status}`)
    const data = await res.json()
    const url = data.data?.[0]?.url
    if (!url) throw new Error('netease audio url not found')
    return String(url).replace(/^http:/, 'https:')
  }
}

providers.kugou = {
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
    const res = await fetch(`https://songsearch.kugou.com/song_search_v2?${query}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://www.kugou.com/',
      },
    })
    if (!res.ok) throw new Error(`kugou search HTTP ${res.status}`)
    const data = await res.json()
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
      const res = await fetch(`https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${hash}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      })
      if (!res.ok) continue
      const data = await res.json()
      if (data.url) return String(data.url)
    }
    throw new Error('kugou audio url not found')
  },
}

const providerHealth = {
  kuwo: { id: 'kuwo', name: '酷我', status: 'unknown', message: '' },
  migu: { id: 'migu', name: '咪咕', status: 'unknown', message: '' },
  netease: { id: 'netease', name: '网易云', status: 'unknown', message: '' },
  kugou: { id: 'kugou', name: '酷狗', status: 'unknown', message: '' },
  qq: { id: 'qq', name: 'QQ 音乐', status: 'disabled', message: 'QQ 取流需要登录 Cookie，当前未启用' },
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

const QUALITY_MAP = {
  '128k': 'low',
  '320k': 'medium',
  flac: 'high',
  flac24bit: 'lossless',
}
// 按可靠性排序；netease 通过 cloudsearch/player 接口接入，kugou 使用移动端接口。
const PROVIDER_ORDER = ['kuwo', 'migu', 'kugou']
const SOURCE_MAP = {
  kw: 'kuwo',
  wy: 'netease',
  tx: 'qq',
  kg: 'kugou',
  mg: 'migu',
}
const QUALITY_LADDER = ['flac24bit', 'flac', '320k', '128k']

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

// 平台有时会返回“地址存在但内容不是音频”（例如咪咕部分歌曲返回 JSON），
// 这里实际探测一次，避免把死链交给播放器。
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
  for (const candidate of candidates) {
    const start = Math.max(0, QUALITY_LADDER.indexOf(qualityKey))
    for (let index = start; index < QUALITY_LADDER.length; index++) {
      const currentQuality = QUALITY_LADDER[index]
      try {
        const rawUrl = await withTimeout(
          providers[provider].getAudioUrl(candidate.song, QUALITY_MAP[currentQuality]),
          12000,
          '取址超时',
        )
        if (!rawUrl) {
          lastError = 'no url'
          continue
        }
        const audioUrl = await normalizeAudioUrl(String(rawUrl))
        if (audioUrl) {
          markProvider(provider, 'ok')
          return { audioUrl, quality: currentQuality, score: candidate.score, song: candidate.song }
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
      enabled: PROVIDER_ORDER,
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
    migu: ['演员', '薛之谦'],
    kugou: ['演员', '薛之谦'],
  }
  await Promise.all(Object.entries(probes).map(async([id, [name, singer]]) => {
    if (!providers[id]) return
    await resolveFromProvider(id, `${name} ${singer}`, name, singer, '320k')
  }))
}

server.listen(PORT, HOST, () => {
  console.log(`Free MusicDock 本地取址服务已启动：http://${HOST}:${PORT}`)
  console.log('接口：GET /url?name=歌曲名&singer=歌手&quality=320k&source=kw')
  void probeProviders()
})
