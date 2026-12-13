const R = require('./recorder.cjs')
const { launch, Rec, ctx, sleep, W, H } = R
const only = process.argv.slice(2)
const fs = require('fs')
const path = require('path')

const snap = (rec, key, sels) => ctx.page.evaluate((sels) => {
  const out = {}
  for (const [k, s] of Object.entries(sels)) out[k] = Array.from(document.querySelectorAll(s)).slice(0, 40).map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })
  return out
}, sels).then(o => { rec.notes[key] = o })

;(async() => {
  let { app, page, userDataDir } = await launch({ setting: { 'player.audioVisualization': true }, args: ['--force-device-scale-factor=3'] })
  const init = async() => {
    await app.evaluate(({ BrowserWindow }, [w, h]) => { const win = BrowserWindow.getAllWindows()[0]; win.setContentSize(w, h) }, [W, H])
    await sleep(900)
    ctx.page = page; ctx.pos = [1300, 860]
    page.on('close', () => console.log('  ## page close'))
    app.process().once('exit', (code, signal) => console.log('  ## app exit', code, signal))
    console.log('userDataDir', userDataDir, 'dpr', await page.evaluate(() => devicePixelRatio))
  }
  await init()
  let dead = false
  const isDead = e => /has been closed|Target closed|browser has been closed/i.test(String(e.message))
  const run = async(name, fn) => {
    const rec = new Rec(name); const cdp = await app.context().newCDPSession(page); rec.attach(cdp); ctx.rec = rec
    try { await rec.start(); await fn(rec) } catch (e) { console.log('  !! scene error', name, String(e.message).slice(0, 160)); rec.mark('error'); if (isDead(e)) dead = true }
    try { await rec.stop() } catch (e) { if (isDead(e)) dead = true }
    ctx.rec = null
  }
  const want = n => !only.length || only.includes(n)
  const nav = name => ctx.byText(name, 'a')
  const hideBtn = () => page.locator('button[aria-label^="隐藏详情页"]')
  const hideDetail = async() => { if (await hideBtn().count() && await hideBtn().first().isVisible().catch(() => false)) { await hideBtn().first().click(); await sleep(1300) } }
  const heroTitle = () => page.evaluate(() => document.querySelector('.player-dock__title')?.textContent.trim() ?? '')
  const prepHero = async() => {
    await hideDetail()
    if ((await heroTitle()).includes('小美满')) return
    await page.getByRole('radio', { name: '聚合搜索' }).click().catch(() => {})
    const input = page.locator('#toolbar input')
    await input.click(); await input.fill('小美满'); await input.press('Enter')
    await R.waitRows(page); await sleep(2200)
    const idx = await page.evaluate(() => Math.max(0, Array.from(document.querySelectorAll('.list-item')).findIndex(li => li.querySelectorAll('.list-item-cell')[2]?.textContent.includes('周深'))))
    await page.mouse.move(600, 187 + idx * 37); await page.mouse.dblclick(600, 187 + idx * 37)
    await page.waitForFunction(() => (document.querySelector('.player-dock__title')?.textContent ?? '').includes('小美满'), null, { timeout: 20000 }).catch(() => {})
    await sleep(2500)
    const pb = await ctx.box('.player-dock__progress')
    if (pb) { await page.mouse.click(pb.l + pb.w * 0.2, pb.y); await sleep(3600) }
    await ctx.page.mouse.move(1200, 620)
    console.log('prepHero', await R.state(page))
  }
  const prepDetail = async() => { await prepHero(); if (!(await hideBtn().count())) { await page.locator('.player-dock__cover').click(); await sleep(1600) } }
  let heroIdx = 0

  try {
    if (want('search') && !dead) {
      await page.getByRole('radio', { name: '聚合搜索' }).click().catch(() => {}); await sleep(700)
      await run('search', async(rec) => {
        await page.locator('#toolbar input').fill(''); await sleep(1100)
        await ctx.click(await ctx.box('#toolbar input'), { glide: 640, post: 280 }); rec.mark('focus')
        for (const ch of '小美满') { await page.keyboard.type(ch); rec.mark('type:' + ch); await sleep(260) }
        await sleep(320)
        await page.keyboard.press('Enter'); rec.mark('enter')
        await R.waitRows(page); rec.mark('rows'); await sleep(2100)
        for (const n of ['酷我音乐', '酷狗音乐', 'QQ音乐', '网易云音乐', '咪咕音乐', '聚合搜索']) {
          await ctx.click(await ctx.byText(n, '[role=radio]'), { glide: 300 }); rec.mark('tab:' + n)
          await sleep(1650); rec.mark('tabrows:' + n)
        }
        await sleep(2000)
        await snap(rec, 'layout', { input: '#toolbar input', tabs: '.fmd-page-toolbar [role=radio]', rows: '.list-item', panel: '.fmd-content-panel', nav: 'a[role=tab]', toolbar: '#toolbar' })
        rec.notes.state = await R.state(page)
        rec.notes.heroIdx = await page.evaluate(() => Array.from(document.querySelectorAll('.list-item')).findIndex(li => li.querySelectorAll('.list-item-cell')[2]?.textContent.includes('周深')))
      })
    }

    if (want('browse') && !dead) {
      await hideDetail()
      await run('browse', async(rec) => {
        await sleep(600)
        await ctx.click(await nav('歌单'), { post: 700 }); rec.mark('nav:songlist')
        await page.waitForFunction(() => Array.from(document.querySelectorAll('.fmd-content-panel li img')).filter(i => i.complete && i.naturalWidth).length >= 8, null, { timeout: 15000 }).catch(() => {})
        rec.mark('covers'); await sleep(1500)
        await ctx.glide(790, 480, 520); await ctx.wheel(780, 1800); rec.mark('scrolldown'); await sleep(350)
        await ctx.wheel(-780, 1400); rec.mark('scrollup'); await sleep(600)
        await ctx.click(await ctx.box('.fmd-content-panel li', 0), { post: 500 }); rec.mark('card')
        await page.waitForFunction(() => document.querySelectorAll('.list-item').length >= 5, null, { timeout: 20000 }).catch(() => {})
        rec.mark('detail'); await sleep(2000)
        const play = await page.evaluate(() => { let best = null; for (const b of document.querySelectorAll('button')) { if (b.textContent.trim() !== '播放' || b.getBoundingClientRect().y > 200 || b.getBoundingClientRect().width < 4) continue; const r = b.getBoundingClientRect(); if (!best || r.y < best.y) best = { x: r.x + r.width / 2, y: r.y + r.height / 2 } } return best })
        await ctx.click(play, { post: 200 }); rec.mark('play')
        await ctx.glide(1020, 560, 600); await sleep(4300)
        await ctx.click(await nav('排行榜'), { post: 400 }); rec.mark('nav:leaderboard')
        await R.waitRows(page); rec.mark('board:hot'); await sleep(1300)
        for (const b of ['新歌榜', '飙升榜']) { await ctx.click(await ctx.byText(b, 'li,button,div'), { post: 150 }); rec.mark('board:' + b); await sleep(1500) }
        await sleep(500)
        await snap(rec, 'layout', { nav: 'a[role=tab]', boardItems: '.fmd-content-panel li', rows: '.list-item' })
        rec.notes.state = await R.state(page)
      })
    }

    if (want('dock') && !dead) {
      await hideDetail()
      await page.getByRole('radio', { name: '聚合搜索' }).click().catch(() => {})
      const input = page.locator('#toolbar input')
      await input.click(); await input.fill('小美满'); await input.press('Enter')
      await R.waitRows(page); await sleep(2200)
      heroIdx = await page.evaluate(() => Math.max(0, Array.from(document.querySelectorAll('.list-item')).findIndex(li => li.querySelectorAll('.list-item-cell')[2]?.textContent.includes('周深'))))
      await run('dock', async(rec) => {
        await sleep(1000)
        await ctx.dblclick(await ctx.box('.list-item', heroIdx)); rec.mark('play')
        await ctx.glide(1040, 575, 640)
        await sleep(5600)
        await snap(rec, 'layout', { cover: '.player-dock__cover', title: '.player-dock__title', transport: '.player-dock__transport-btn', dock: '.player-dock', timeline: '.player-dock__timeline', actions: '.player-dock__actions button', rows: '.list-item' })
        rec.notes.state = await R.state(page)
      })
    }

    if (want('detail') && !dead) {
      await prepHero()
      await run('detail', async(rec) => {
        await sleep(800)
        await ctx.click(await ctx.box('.player-dock__cover'), { post: 0 }); rec.mark('open')
        await ctx.glide(1130, 150, 760)
        for (let i = 0; i < 6; i++) { await sleep(1800); rec.notes['lyric' + i] = await page.evaluate(() => { const ls = Array.from(document.querySelectorAll('.lyric .line-mode')); const a = ls.findIndex(l => l.classList.contains('active')); return { n: ls.length, a, t: ls[a]?.textContent.trim().slice(0, 30) } }) }
        await snap(rec, 'layout', { cover: '.left img', lyric: '.lyric' })
        rec.notes.state = await R.state(page)
      })
    }

    if (want('detail2') && !dead) {
      await hideDetail()
      if (!(await heroTitle()).includes('小美满')) {
        await page.getByRole('radio', { name: '聚合搜索' }).click().catch(() => {})
        const input = page.locator('#toolbar input')
        await input.click(); await input.fill('小美满'); await input.press('Enter')
        await R.waitRows(page); await sleep(2200)
        await page.mouse.move(600, 187); await page.mouse.dblclick(600, 187)
        await page.waitForFunction(() => (document.querySelector('.player-dock__title')?.textContent ?? '').includes('小美满'), null, { timeout: 20000 }).catch(() => {})
        await sleep(2500)
      }
      const frac = Number(process.env.FMD_SEEK || 0.235)
      const pb = await ctx.box('.player-dock__progress')
      if (pb) { await page.mouse.click(pb.l + pb.w * frac, pb.y); await sleep(3600) }
      await page.mouse.move(1200, 620)
      console.log('state', await R.state(page))
      await run('detail2', async(rec) => {
        await sleep(800)
        await ctx.click(await ctx.box('.player-dock__cover'), { post: 0 }); rec.mark('open')
        await ctx.glide(1130, 150, 760)
        const lines = []
        const t0 = R.now()
        while (R.now() - t0 < 26) {
          lines.push([R.now(), await page.evaluate(() => { const ls = Array.from(document.querySelectorAll('.lyric .line-mode')); const a = ls.findIndex(l => l.classList.contains('active')); return a + ':' + (ls[a]?.textContent.trim().slice(0, 16) ?? '') })])
          await sleep(200)
        }
        rec.notes.lines = lines
        await hideDetail()
      })
    }


    if (want('eq') && !dead) {
      await prepDetail()
      await run('eq', async(rec) => {
        await sleep(700)
        await ctx.click(await ctx.box('button[aria-label^="音效设置"]'), { post: 0 }); rec.mark('open')
        await sleep(1800)
        for (const p of ['舞曲', '摇滚', '人声', '古典']) { await ctx.click(await ctx.byText(p, 'button'), { glide: 320, post: 0 }); rec.mark('preset:' + p); await sleep(950) }
        await ctx.glide(1000, 660, 520); await sleep(650); rec.mark('settle')
        await ctx.click({ x: 1045, y: 179 }, { glide: 340 }); rec.mark('close')
        await sleep(1000)
        await hideDetail()
      })
    }

    if (want('lyricwin') && !dead) {
      await prepHero()
      const lrcBtn = await ctx.box('.player-dock__actions button', 1)
      await ctx.click(lrcBtn, { post: 1500 })
      const lw = app.windows().find(w => w.url().includes('renderer-lyric'))
      console.log('lyric window', !!lw)
      if (lw) {
        await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('renderer-lyric')); if (w) { const b = w.getBounds(); w.setBounds({ x: 2700, y: 1250, width: b.width, height: b.height }) } })
        await sleep(600)
        const lcdp = await app.context().newCDPSession(lw)
        const rec = new Rec('lyricwin', 'png'); rec.attach(lcdp)
        await rec.start(); await ctx.glide(1100, 200, 700); await sleep(12000); await rec.stop()
        console.log('lyric vp', await lw.evaluate(() => [innerWidth, innerHeight, devicePixelRatio].join('x')), 'text', (await lw.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 80))
      }
      await ctx.click(await ctx.box('.player-dock__actions button', 1), { post: 600 })
    }

    if (want('themes') && !dead) {
      await hideDetail()
      await run('themes', async(rec) => {
        await sleep(700)
        await ctx.click(await nav('设置'), { post: 0 }); rec.mark('nav:setting'); await sleep(2000)
        await ctx.click(await ctx.byText('更多主题'), { post: 0 }); rec.mark('more'); await sleep(1200)
        for (const t of ['蓝田生玉', '橙黄橘绿', '重斤球紫', '热情似火']) { await ctx.click(await ctx.byText(t, 'li'), { glide: 340, post: 0 }); rec.mark('theme:' + t); await sleep(860) }
        await sleep(500)
        await ctx.click(await ctx.byText('绿意盎然', 'li'), { glide: 340, post: 0 }); rec.mark('theme:绿意盎然')
        await ctx.glide(990, 210, 640)
        await sleep(2100)
        await snap(rec, 'layout', { themes: 'li[aria-label]', section: '.fmd-content-panel', nav: 'a[role=tab]' })
      })
    }

    if (want('montage') && !dead) {
      await hideDetail()
      await run('montage', async(rec) => {
        await sleep(600)
        await ctx.click(await nav('我的列表'), { post: 0 }); rec.mark('mylist'); await sleep(1800)
        await ctx.glide(830, 480, 520); await ctx.wheel(240, 1000); rec.mark('scroll'); await sleep(800)
        await ctx.click(await nav('设置'), { post: 0 }); rec.mark('setting'); await sleep(1600)
        for (const s of ['数据同步', '开放 API']) { await ctx.click(await ctx.byText(s, 'h2[role=tab]'), { post: 0 }); rec.mark('sec:' + s); await sleep(1800) }
        await ctx.click(await nav('下载'), { post: 0 }); rec.mark('download'); await sleep(1600)
        rec.notes.state = await R.state(page)
      })
    }
  } catch (e) { console.log('!! fatal', e.message); if (isDead(e)) dead = true }

  if (want('assets') && !dead) {
    try {
      const A = path.join(process.env.FMD_WORK || '/tmp/fmd-promo-work', 'assets'); fs.rmSync(A, { recursive: true, force: true }); fs.mkdirSync(A + '/covers', { recursive: true })
      await hideDetail()
      fs.writeFileSync(A + '/hero-url.txt', await page.evaluate(() => document.querySelector('.player-dock__cover img')?.src ?? ''))
      await page.evaluate(h => { location.hash = '#' + h }, '/songList/list'); await sleep(5500)
      let n = 0; const seen = new Set()
      for (let k = 0; k < 4 && n < 48; k++) {
        const imgs = page.locator('.fmd-content-panel li img'); const c = await imgs.count()
        for (let i = 0; i < c && n < 48; i++) {
          const img = imgs.nth(i); const src = await img.getAttribute('src')
          if (!src || seen.has(src) || !(await img.isVisible().catch(() => false))) continue
          seen.add(src)
          await img.screenshot({ path: `${A}/covers/cover-${String(n).padStart(3, '0')}.png` }).then(() => n++).catch(() => {})
        }
        await page.mouse.move(790, 480); await page.mouse.wheel(0, 1400); await sleep(1100)
      }
      console.log('covers saved', n)
      await page.screenshot({ path: A + '/grid-still.png', scale: 'css' })
      await page.evaluate(h => { location.hash = '#' + h }, '/download'); await sleep(1500)
      await page.screenshot({ path: A + '/download-still.png', scale: 'css' })
    } catch (e) { console.log('!! assets', e.message) }
  }
  try { await app.close() } catch (e) { /* already gone */ }
})().catch(e => { console.error(e); process.exit(1) })
