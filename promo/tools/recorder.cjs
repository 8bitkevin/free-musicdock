// Frame-accurate screencast recorder for the isolated Free MusicDock instance.
const { launch } = require('./launch.cjs')
const fs = require('fs')
const path = require('path')
// Scratch folder for everything the pipeline writes (frames, clips, audio, the local project copy).
const WORK = process.env.FMD_WORK || '/tmp/fmd-promo-work'
const REC = path.join(WORK, 'rec')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const now = () => Date.now() / 1000

class Rec {
  constructor(name, fmt = 'jpeg', q = 95) {
    this.dir = path.join(REC, name)
    fs.rmSync(this.dir, { recursive: true, force: true })
    fs.mkdirSync(path.join(this.dir, 'frames'), { recursive: true })
    this.n = 0; this.ts = []; this.events = []; this.cursor = []; this.notes = {}
    this.fmt = fmt; this.q = q; this.active = false; this.cdp = null
  }
  attach(cdp) {
    this.cdp = cdp
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      if (!this.active) return
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      const i = this.n++
      const file = `${String(i).padStart(6, '0')}.${this.fmt}`
      this.ts.push([metadata.timestamp, file, metadata.deviceWidth, metadata.deviceHeight])
      fs.writeFileSync(path.join(this.dir, 'frames', file), Buffer.from(data, 'base64'))
    })
  }
  async start() {
    this.active = true; this.t0 = now()
    await this.cdp.send('Page.startScreencast', { format: this.fmt, ...(this.fmt === 'jpeg' ? { quality: this.q } : {}), everyNthFrame: 1 })
  }
  mark(name, extra) { this.events.push({ t: now(), name, ...(extra || {}) }) }
  async stop() {
    await this.cdp.send('Page.stopScreencast').catch(() => {})
    await sleep(250); this.active = false
    const first = this.ts.length ? this.ts[0][0] : this.t0
    fs.writeFileSync(path.join(this.dir, 'meta.json'), JSON.stringify({
      name: path.basename(this.dir), firstTs: first, t0: this.t0,
      frames: this.ts.map(([t, f]) => [+(t - first).toFixed(4), f]),
      events: this.events.map(e => ({ ...e, t: +(e.t - first).toFixed(4) })),
      cursor: this.cursor.map(([t, x, y, a]) => [+(t - first).toFixed(4), Math.round(x), Math.round(y), a]),
      notes: this.notes,
    }))
    console.log(`[rec] ${path.basename(this.dir)} frames=${this.n} dur=${(this.ts.length ? this.ts[this.ts.length - 1][0] - first : 0).toFixed(2)}s events=${this.events.map(e => e.name).join(',')}`)
  }
}

const W = 1202, H = 776
const ctx = {
  pos: [1300, 860], rec: null, page: null,
  async glide(x2, y2, dur = 420) {
    const [x1, y1] = this.pos
    const steps = Math.max(6, Math.round(dur / 12))
    for (let i = 1; i <= steps; i++) {
      const p = i / steps
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
      const x = x1 + (x2 - x1) * e, y = y1 + (y2 - y1) * e
      await this.page.mouse.move(x, y)
      if (this.rec && this.rec.active) this.rec.cursor.push([now(), x, y])
      await sleep(dur / steps)
    }
    this.pos = [x2, y2]
  },
  async press(x, y, hold = 70) {
    await this.page.mouse.down(); if (this.rec && this.rec.active) this.rec.cursor.push([now(), x, y, 'down'])
    await sleep(hold)
    await this.page.mouse.up(); if (this.rec && this.rec.active) this.rec.cursor.push([now(), x, y, 'up'])
  },
  async click(pt, o = {}) {
    const [x, y] = pt.x != null ? [pt.x, pt.y] : pt
    await this.glide(x, y, o.glide ?? 380); await sleep(o.pre ?? 50)
    await this.press(x, y, o.hold ?? 70)
    this.rec?.mark('click', { x: Math.round(x), y: Math.round(y) })
    await sleep(o.post ?? 0)
  },
  async dblclick(pt) {
    const [x, y] = [pt.x, pt.y]
    await this.glide(x, y, 420); await sleep(70)
    await this.press(x, y, 55); await sleep(80); await this.press(x, y, 55)
    this.rec?.mark('dblclick', { x: Math.round(x), y: Math.round(y) })
  },
  async box(sel, nth = 0) {
    return this.page.evaluate(([s, i]) => {
      const el = document.querySelectorAll(s)[i]
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, t: r.y, w: r.width, h: r.height }
    }, [sel, nth])
  },
  async byText(text, sel = 'button,[role=radio],[role=tab],a,li,span,label') {
    return this.page.evaluate(([s, t]) => {
      let best = null
      for (const el of document.querySelectorAll(s)) {
        if ((el.textContent ?? '').trim() !== t) continue
        const r = el.getBoundingClientRect()
        if (r.width < 4 || r.height < 4) continue
        if (!best || r.width * r.height < best.w * best.h) best = { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, t: r.y, w: r.width, h: r.height }
      }
      return best
    }, [sel, text])
  },
  async wheel(dy, dur) {
    const steps = Math.max(1, Math.round(dur / 16))
    for (let i = 0; i < steps; i++) { await this.page.mouse.wheel(0, dy / steps); await sleep(16) }
  },
  async resCount() { return this.page.evaluate(() => performance.getEntriesByType('resource').length) },
}

const state = async(page) => page.evaluate(() => ({
  rows: document.querySelectorAll('.list-item').length,
  title: document.querySelector('.player-dock__title')?.textContent.trim(),
  time: document.querySelector('.player-dock__timeline')?.textContent.replace(/\s+/g, ' '),
}))

const waitRows = async(page) => {
  await page.waitForFunction(() => document.querySelectorAll('.list-item').length > 0, null, { timeout: 20000 }).catch(() => console.log('  ! rows timeout'))
  await sleep(350)
}

module.exports = { launch, Rec, ctx, sleep, now, W, H, state, waitRows, REC }
