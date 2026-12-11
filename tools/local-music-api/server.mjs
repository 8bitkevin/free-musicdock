import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HOST = '127.0.0.1'
const configuredPort = Number(process.env.FMD_API_PORT)
const PORT = Number.isInteger(configuredPort) && configuredPort >= 0 && configuredPort <= 65535 ? configuredPort : 0
const TOKEN = process.env.FMD_API_TOKEN || ''
const INSTANCE = process.env.FMD_API_INSTANCE || randomUUID()
const RATE_LIMIT = Number(process.env.FMD_API_RATE_LIMIT) > 0 ? Number(process.env.FMD_API_RATE_LIMIT) : 120
if (!TOKEN) throw new Error('FMD_API_TOKEN is required')

const requestContext = new AsyncLocalStorage()
const abortableFetch = (input, init = {}) => {
  const contextSignal = requestContext.getStore()
  const signals = [init.signal, contextSignal].filter(Boolean)
  return fetch(input, {
    ...init,
    signal: signals.length ? AbortSignal.any(signals) : undefined,
  })
}

// 所有平台取流均由本项目自行实现，服务不依赖任何第三方取流库。
const providers = {}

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

// 网易云：搜索走公开的 cloudsearch 接口，取流走 player/url。
providers.netease = {
  async search(keyword) {
    const form = new URLSearchParams({
      s: keyword,
      type: '1',
      limit: '20',
      offset: '0',
    })
    const res = await abortableFetch('https://music.163.com/api/cloudsearch/pc', {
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
  },

  async getAudioUrl(song, quality) {
    const id = song.id || song.extra?.song_id
    const br = NETEASE_BR[quality] || 320000
    const res = await abortableFetch(`https://music.163.com/api/song/enhance/player/url?ids=[${id}]&br=${br}`, {
      headers: NETEASE_HEADERS,
    })
    if (!res.ok) throw new Error(`netease url HTTP ${res.status}`)
    const data = await res.json()
    const url = data.data?.[0]?.url
    if (!url) throw new Error('netease audio url not found')
    return String(url).replace(/^http:/, 'https:')
  },
}

// 酷我：搜索走 web 搜索页，取址走 mobi 签名接口，失败时用 antiserver 兜底。
const KUWO_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const KUWO_BR = {
  low: ['128kmp3'],
  medium: ['320kmp3'],
  high: ['flac'],
  lossless: ['2000kflac', 'flac'],
}

providers.kuwo = {
  async search(keyword) {
    const query = new URLSearchParams({
      vipver: '1',
      client: 'kt',
      ft: 'music',
      cluster: '0',
      strategy: '2012',
      encoding: 'utf8',
      rformat: 'json',
      mobi: '1',
      issubtitle: '1',
      show_copyright_off: '1',
      pn: '0',
      rn: '10',
      all: keyword,
    })
    const res = await abortableFetch(`https://www.kuwo.cn/search/searchMusicBykeyWord?${query}`, {
      headers: { 'User-Agent': KUWO_UA, Referer: 'https://www.kuwo.cn/' },
      redirect: 'follow',
    })
    if (!res.ok) throw new Error(`kuwo search HTTP ${res.status}`)
    const data = await res.json()
    return (data.abslist || [])
      .filter(item => item.MUSICRID && item.SONGNAME)
      .map(item => {
        const rid = String(item.MUSICRID).replace(/^MUSIC_/, '')
        return {
          source: 'kuwo',
          id: rid,
          name: item.SONGNAME,
          artist: item.ARTIST || '',
          album: item.ALBUM || '',
          duration: Number(item.DURATION || 0),
          extra: { rid },
        }
      })
  },

  async getAudioUrl(song, quality) {
    const rid = song.extra?.rid || song.id
    for (const br of KUWO_BR[quality] || KUWO_BR.medium) {
      const query = new URLSearchParams({
        f: 'web',
        source: 'kwplayercar_ar_6.0.0.9_B_jiakong_vh.apk',
        from: 'PC',
        type: 'convert_url_with_sign',
        br,
        rid,
        user: `C_APK_guanwang_${Date.now()}`,
      })
      const res = await abortableFetch(`https://mobi.kuwo.cn/mobi.s?${query}`, {
        headers: { 'User-Agent': KUWO_UA },
      })
      if (!res.ok) continue
      const data = await res.json()
      if (data.data?.url) return String(data.data.url)
    }
    if (quality === 'low' || quality === 'medium') {
      const res = await abortableFetch(`https://antiserver.kuwo.cn/anti.s?type=convert_url&format=mp3&response=url&rid=MUSIC_${rid}`, {
        headers: { 'User-Agent': KUWO_UA },
      })
      if (res.ok) {
        const text = (await res.text()).trim()
        if (/^https?:\/\//.test(text)) return text
      }
    }
    throw new Error('kuwo audio url not found')
  },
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
    const res = await abortableFetch(`https://songsearch.kugou.com/song_search_v2?${query}`, {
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
      const res = await abortableFetch(`https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${hash}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      })
      if (!res.ok) continue
      const data = await res.json()
      if (data.url) return String(data.url)
      const message = data.error || data.err_msg
      if (message) {
        // 限流需要立即上报并触发冷却；付费/版权提示则继续尝试下一个 hash。
        if (isRateLimitedMessage(message)) throw new Error(String(message))
        continue
      }
    }
    throw new Error('kugou audio url not found')
  },
}

const providerHealth = {
  kuwo: { id: 'kuwo', name: '酷我', status: 'unknown', message: '' },
  migu: { id: 'migu', name: '咪咕', status: 'disabled', message: '咪咕取流受平台反爬限制，当前未启用' },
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
const PROVIDER_ORDER = ['kuwo', 'netease', 'kugou']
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

const withTimeout = (operation, ms, message, parentSignal) => new Promise((resolve, reject) => {
  const controller = new AbortController()
  let settled = false
  const finish = (callback, value) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    parentSignal?.removeEventListener('abort', onAbort)
    callback(value)
  }
  const onAbort = () => {
    controller.abort()
    finish(reject, new Error('请求已取消'))
  }
  const timer = setTimeout(() => {
    controller.abort()
    finish(reject, new Error(message))
  }, ms)
  if (parentSignal?.aborted) {
    onAbort()
    return
  }
  parentSignal?.addEventListener('abort', onAbort, { once: true })
  requestContext.run(controller.signal, operation).then(
    value => finish(resolve, value),
    error => finish(reject, error),
  )
})

const searchCache = new Map()
const SEARCH_CACHE_TTL = 10 * 60 * 1000

// 平台限流后的冷却时间：酷狗移动端接口在短时间内多次取址会返回
// “您操作太频繁了”，之后所有请求都会失败，必须暂停一段时间再恢复。
const PROVIDER_COOLDOWN_MS = 10 * 60 * 1000
// 同一首歌短时间内重复失败时不再反复请求平台，避免限流和无效日志。
const FAILURE_CACHE_TTL = 60 * 1000
const providerCooldownUntil = new Map()
const failureCache = new Map()

const isRateLimitedMessage = message => /操作太频繁|请求过于频繁|too\s*frequent|rate.?limit|频繁/i.test(String(message || ''))

const setProviderCooldown = (id, message) => {
  providerCooldownUntil.set(id, Date.now() + PROVIDER_COOLDOWN_MS)
  markProvider(id, 'rate_limited', message || '平台限流，已暂停该音源')
}

const isProviderReady = id => (providerCooldownUntil.get(id) ?? 0) <= Date.now()

const rateLimitedError = () => Object.assign(new Error('provider_rate_limited'), { code: 'RATE_LIMITED' })

const searchProvider = async(provider, keyword, signal) => {
  const key = `${provider}:${keyword}`
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL) return cached.songs
  const songs = await withTimeout(() => providers[provider].search(keyword), 12000, '搜索超时', signal)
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
const isPlayable = async(url, signal) => {
  try {
    return await withTimeout(async() => {
      const response = await abortableFetch(url, {
        headers: { Range: 'bytes=0-1023' },
        redirect: 'follow',
      })
      if (response.status !== 200 && response.status !== 206) return false
      const type = (response.headers.get('content-type') || '').toLowerCase()
      if (!type) return false
      if (type.includes('json') || type.includes('html') || type.includes('xml')) return false
      return type.startsWith('audio/') || type.includes('octet-stream') || type.includes('mpegurl')
    }, 8000, '音频探测超时', signal)
  } catch {
    return false
  }
}

const normalizeAudioUrl = async(url, signal) => {
  if (await isPlayable(url, signal)) return url
  if (url.startsWith('http:')) {
    const httpsUrl = `https:${url.slice(5)}`
    if (await isPlayable(httpsUrl, signal)) return httpsUrl
  }
  return null
}

const resolveFromProvider = async(provider, keyword, name, singer, qualityKey, signal) => {
  if (!isProviderReady(provider)) return null
  let songs
  try {
    songs = await searchProvider(provider, keyword, signal)
    markProvider(provider, 'ok')
  } catch (error) {
    if (isRateLimitedMessage(error.message)) {
      setProviderCooldown(provider, error.message)
      throw rateLimitedError()
    }
    markProvider(provider, 'error', error.message)
    console.error(`[search] ${provider} -> ${error.message}`)
    return null
  }
  // 酷狗对短时间内的重复取址非常敏感，限制候选数量，避免一次请求打出十几个请求。
  const candidates = pickCandidates(songs, name, singer, provider === 'kugou' ? 2 : 4)
  if (!candidates.length) {
    markProvider(provider, 'ok', 'no matching song')
    return null
  }

  let lastError = ''
  let attempts = 0
  for (const candidate of candidates) {
    const start = Math.max(0, QUALITY_LADDER.indexOf(qualityKey))
    for (let index = start; index < QUALITY_LADDER.length; index++) {
      if (++attempts > 3) break
      const currentQuality = QUALITY_LADDER[index]
      try {
        const rawUrl = await withTimeout(
          () => providers[provider].getAudioUrl(candidate.song, QUALITY_MAP[currentQuality]),
          12000,
          '取址超时',
          signal,
        )
        if (!rawUrl) {
          lastError = 'no url'
          continue
        }
        const audioUrl = await normalizeAudioUrl(String(rawUrl), signal)
        if (audioUrl) {
          markProvider(provider, 'ok')
          return { audioUrl, quality: currentQuality, score: candidate.score, song: candidate.song }
        }
        lastError = 'url not playable'
      } catch (error) {
        lastError = error.message
        console.error(`[url] ${provider}/${currentQuality} -> ${error.message}`)
        if (isRateLimitedMessage(error.message)) {
          setProviderCooldown(provider, error.message)
          throw rateLimitedError()
        }
      }
    }
    if (attempts > 3) break
  }
  markProvider(provider, 'error', lastError || 'no playable url')
  return null
}

const sendJson = (res, status, body) => {
  if (res.destroyed || res.writableEnded) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

const isAuthorized = req => {
  const header = req.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false
  const supplied = Buffer.from(header.slice(7))
  const expected = Buffer.from(TOKEN)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

const isRateLimited = (req, limit, buckets) => {
  const key = req.socket.remoteAddress || HOST
  const now = Date.now()
  let bucket = buckets.get(key)
  if (!bucket || now - bucket.startedAt >= 60_000) {
    bucket = { startedAt: now, count: 0 }
    buckets.set(key, bucket)
  }
  bucket.count += 1
  return bucket.count > limit
}

export const startServer = ({
  port = PORT,
  providerOrder = PROVIDER_ORDER,
  resolveSong = resolveFromProvider,
  rateLimit = RATE_LIMIT,
} = {}) => new Promise((resolve, reject) => {
  const rateBuckets = new Map()
  const server = http.createServer(async(req, res) => {
    if (req.headers.origin) return sendJson(res, 403, { error: 'origin_forbidden' })
    if (isRateLimited(req, rateLimit, rateBuckets)) return sendJson(res, 429, { error: 'rate_limited' })
    if (!isAuthorized(req)) return sendJson(res, 401, { error: 'unauthorized' })
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' })

    const url = new URL(req.url || '/', `http://${req.headers.host || HOST}`)
    if (url.pathname === '/health') {
      const address = server.address()
      return sendJson(res, 200, {
        ok: true,
        instance: INSTANCE,
        port: typeof address === 'object' && address ? address.port : port,
        providers: Object.values(providerHealth),
        enabled: providerOrder,
      })
    }
    if (url.pathname !== '/url') return sendJson(res, 404, { error: 'not_found' })

    const name = (url.searchParams.get('name') || '').trim().slice(0, 300)
    const singer = (url.searchParams.get('singer') || '').trim().slice(0, 300)
    if (!name) return sendJson(res, 400, { error: 'missing_name' })

    const qualityKey = (url.searchParams.get('quality') || '320k').toLowerCase()
    if (!(qualityKey in QUALITY_MAP)) return sendJson(res, 400, { error: 'invalid_quality' })
    const source = (url.searchParams.get('source') || '').toLowerCase()
    const started = Date.now()
    const keyword = [name, singer].filter(Boolean).join(' ')
    const preferred = SOURCE_MAP[source] || ''
    const requestKey = `${normalize(name)}|${normalize(singer)}|${qualityKey}|${source}`
    const failedUntil = failureCache.get(requestKey) ?? 0
    if (failedUntil > Date.now()) {
      return sendJson(res, 404, { error: 'not_found', message: '暂无可用音频，请稍后重试' })
    }
    failureCache.delete(requestKey)

    const allProviders = [...new Set([preferred, ...providerOrder].filter(id => id && providerOrder.includes(id) && providers[id]))]
      .filter(id => providerHealth[id]?.status !== 'disabled' && providerHealth[id]?.status !== 'missing')
    const order = allProviders.filter(id => isProviderReady(id))
    if (!order.length && allProviders.length) {
      return sendJson(res, 503, { error: 'provider_rate_limited', message: '音源暂时被限流，请稍后再试' })
    }
    const controller = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) controller.abort()
    })

    try {
      for (const provider of order) {
        if (controller.signal.aborted) return
        let found
        try {
          found = await resolveSong(provider, keyword, name, singer, qualityKey, controller.signal)
        } catch (error) {
          if (error?.code === 'RATE_LIMITED') {
            setProviderCooldown(provider, error.message)
            continue
          }
          throw error
        }
        if (!found) continue
        failureCache.delete(requestKey)
        console.log(`[ok] ${provider}/${found.quality} ${Date.now() - started}ms`)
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
      if (controller.signal.aborted) return
      const limited = order.some(id => providerHealth[id]?.status === 'rate_limited')
      if (!limited) failureCache.set(requestKey, Date.now() + FAILURE_CACHE_TTL)
      console.error(`[fail] 无可用地址 providers=${order.join(',')}`)
      return limited
        ? sendJson(res, 503, { error: 'provider_rate_limited', message: '音源暂时被限流，请稍后再试' })
        : sendJson(res, 404, { error: 'not_found', message: '未找到可用音频' })
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(`[request] ${error instanceof Error ? error.message : String(error)}`)
        return sendJson(res, 500, { error: 'request_failed' })
      }
    }
  })
  server.once('error', reject)
  server.listen(port, HOST, () => {
    const address = server.address()
    resolve({
      server,
      port: typeof address === 'object' && address ? address.port : port,
      instance: INSTANCE,
    })
  })
})

const probeProviders = async() => {
  const probes = {
    kuwo: ['演员', '薛之谦'],
    netease: ['演员', '薛之谦'],
    kugou: ['演员', '薛之谦'],
  }
  await Promise.all(Object.entries(probes).map(async([id, [name, singer]]) => {
    if (!providers[id]) return
    try {
      await resolveFromProvider(id, `${name} ${singer}`, name, singer, '320k', new AbortController().signal)
    } catch (error) {
      // 探测只用于健康状态；限流等错误已经记录在 providerHealth 中。
      if (error?.code !== 'RATE_LIMITED') console.error(`[probe] ${id} -> ${error.message}`)
    }
  }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await startServer()
  console.log(JSON.stringify({ type: 'fmd-local-api-ready', port, instance: INSTANCE }))
  void probeProviders()
}
