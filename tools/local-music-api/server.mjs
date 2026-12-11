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

const QUALITY_MAP = {
  '128k': 'low',
  '320k': 'medium',
  flac: 'high',
  flac24bit: 'lossless',
}
// 目前实测稳定的平台；netease / qq 的上游接口会 403/500，故不作为默认候选。
const PROVIDER_ORDER = ['kuwo']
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
  if (singers.length && singers.some(item => artist.includes(item))) score += 40
  return score
}

const findSong = async({ name, singer, source }) => {
  const keyword = [name, singer].filter(Boolean).join(' ')
  const preferred = SOURCE_MAP[source] || ''
  const order = [...new Set([preferred, ...PROVIDER_ORDER].filter(item => item && providers[item]))]
  for (const provider of order) {
    if (!providers[provider]) continue
    try {
      const songs = await searchProvider(provider, keyword)
      let best = null
      for (const song of songs) {
        const score = scoreSong(song, name, singer)
        if (!best || score > best.score) best = { song, score }
      }
      if (best && best.score >= 60) return { provider, ...best }
    } catch (error) {
      console.error(`[search] ${provider} ${keyword} -> ${error.message}`)
    }
  }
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
    return sendJson(res, 200, { ok: true, port: PORT, providers: Object.keys(providers) })
  }
  if (url.pathname !== '/url') return sendJson(res, 404, { error: 'not_found' })

  const name = (url.searchParams.get('name') || '').trim()
  const singer = (url.searchParams.get('singer') || '').trim()
  if (!name) return sendJson(res, 400, { error: 'missing_name' })

  const qualityKey = (url.searchParams.get('quality') || '320k').toLowerCase()
  const quality = QUALITY_MAP[qualityKey] || 'medium'
  const source = (url.searchParams.get('source') || '').toLowerCase()
  const started = Date.now()

  try {
    const found = await findSong({ name, singer, source })
    if (!found) return sendJson(res, 404, { error: 'not_found', message: '未找到匹配歌曲' })

    let audioUrl = await withTimeout(providers[found.provider].getAudioUrl(found.song, quality), 15000, '取址超时')
    if (!audioUrl) return sendJson(res, 502, { error: 'no_url' })
    audioUrl = String(audioUrl).replace(/^http:/, 'https:')

    console.log(`[ok] ${name} - ${singer} -> ${found.provider}/${qualityKey} ${Date.now() - started}ms`)
    return sendJson(res, 200, {
      url: audioUrl,
      provider: found.provider,
      quality: qualityKey,
      score: found.score,
      elapsed: Date.now() - started,
      song: {
        id: found.song.id,
        name: found.song.name,
        artist: found.song.artist,
        album: found.song.album,
      },
    })
  } catch (error) {
    console.error(`[fail] ${name} - ${singer} -> ${error.message}`)
    return sendJson(res, 502, { error: 'resolve_failed', message: error.message })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`Free MusicDock 本地取址服务已启动：http://${HOST}:${PORT}`)
  console.log('接口：GET /url?name=歌曲名&singer=歌手&quality=320k&source=kw')
})
