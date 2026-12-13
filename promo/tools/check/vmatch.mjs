#!/usr/bin/env node
// Find the frame in [t0,t1] whose vertical scroll position best matches the frame at tA (same page, any offset).
// usage: vmatch.mjs <recDir> <tA> <t0> <t1> <step>   -> per candidate: best shift (css px, +=content moved up) and residual
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const [d, tA, T0, T1, STEP] = [process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5], +process.argv[6]]
const frames = JSON.parse(readFileSync(d + '/meta.json', 'utf8')).frames
const at = t => frames.filter(f => f[0] <= t + 1e-6).at(-1)
const x0 = 690, x1 = 790, y0 = 170, y1 = 680
const W = Math.round((x1 - x0) / 6), H = Math.round((y1 - y0) / 2)
const strip = f => execFileSync('ffmpeg', ['-v', 'error', '-i', `${d}/frames/${f[1]}`, '-vf', `crop=${(x1 - x0) * 3}:${(y1 - y0) * 3}:${x0 * 3}:${y0 * 3},scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 })
const fa = at(tA), a = strip(fa)
console.log(`A = ${fa[1]} @ ${fa[0]}`)
let last = null
for (let t = T0; t <= T1 + 1e-6; t += STEP) {
  const f = at(t); if (f[1] === last) continue; last = f[1]
  const b = strip(f)
  let best = [Infinity, 0]
  for (let dy = -120; dy <= 400; dy++) { // dy > 0: b's content sits dy*2 px lower than a's (b is scrolled less)
    let sad = 0, n = 0
    for (let r = 0; r < H; r++) { const rr = r + dy; if (rr < 0 || rr >= H) continue; const p = r * W, q = rr * W; for (let c = 0; c < W; c++) sad += Math.abs(a[p + c] - b[q + c]); n += W }
    sad /= n
    if (n > W * H * 0.4 && sad < best[0]) best = [sad, dy * 2]
  }
  console.log(`t=${f[0].toFixed(3)} ${f[1]}  bLowerBy=${best[1]}  residual=${best[0].toFixed(2)}`)
}
