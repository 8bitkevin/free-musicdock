#!/usr/bin/env node
// Vertical scroll offset of a recording over time (pure Node + ffmpeg; no numpy/PIL on this machine).
// usage: vshift.mjs <recDir> <t0> <t1> <step> [x0 x1 y0 y1] [maxCssPerStep]
// Tracking mode: each sample is matched against the previous one inside +-maxCssPerStep, and the offsets accumulate,
// so a periodic grid cannot alias. Offsets are CSS px of the 1202x776 window (negative = content moved up).
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const [d, T0, T1, STEP] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5]]
const [x0, x1, y0, y1] = (process.argv.length >= 9 ? process.argv.slice(6, 10) : [700, 760, 170, 690]).map(Number)
const MAX = +(process.argv[10] || 60)
const frames = JSON.parse(readFileSync(d + '/meta.json', 'utf8')).frames
const at = t => frames.filter(f => f[0] <= t + 1e-6).at(-1)
const W = Math.round((x1 - x0) / 6), H = Math.round((y1 - y0) / 2) // 1 row = 2 CSS px
const strip = file => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${(x1 - x0) * 3}:${(y1 - y0) * 3}:${x0 * 3}:${y0 * 3},scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 })
let prev = null, pf = null, total = 0
for (let t = T0; t <= T1 + 1e-6; t += STEP) {
  const f = at(t), s = strip(`${d}/frames/${f[1]}`)
  if (!prev) { console.log(`t=${f[0].toFixed(3)} ${f[1]}  offset=0 (reference)`); prev = s; pf = f; continue }
  if (f[1] === pf[1]) continue
  const R = Math.round(MAX / 2)
  let best = [Infinity, 0]
  for (let dy = -R; dy <= R; dy++) { // dy > 0: content moved up (scrolled down)
    let sad = 0, n = 0
    for (let r = 0; r < H; r++) { const rr = r + dy; if (rr < 0 || rr >= H) continue; const a = r * W, b = rr * W; for (let c = 0; c < W; c++) sad += Math.abs(prev[a + c] - s[b + c]); n++ }
    sad /= n
    if (sad < best[0]) best = [sad, -dy * 2]
  }
  total += best[1]
  console.log(`t=${f[0].toFixed(3)} ${f[1]}  offset=${total}  (step ${best[1]}, sad ${best[0].toFixed(2)})`)
  prev = s; pf = f
}
