#!/usr/bin/env node
// Whole-frame difference between two frames of a recording: mean abs diff + bounding box of changed CSS px.
// usage: fdiff.mjs <recDir> <ta> <tb> [thr]
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const [d, ta, tb] = [process.argv[2], +process.argv[3], +process.argv[4]]
const thr = +(process.argv[5] || 18)
const frames = JSON.parse(readFileSync(d + '/meta.json', 'utf8')).frames
const at = t => frames.filter(f => f[0] <= t + 1e-6).at(-1)
const S = 4 // downscale factor in source px; 1 out px = 1.333 CSS px
const W = Math.round(3606 / S), H = Math.round(2328 / S)
const load = f => execFileSync('ffmpeg', ['-v', 'error', '-i', `${d}/frames/${f[1]}`, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 })
const fa = at(ta), fb = at(tb), a = load(fa), b = load(fb)
let sum = 0, n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.abs(a[y * W + x] - b[y * W + x]); sum += v; if (v > thr) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } }
const css = v => Math.round(v * S / 3)
console.log(`${fa[1]}@${fa[0]} vs ${fb[1]}@${fb[0]}: mean=${(sum / (W * H)).toFixed(3)} changed=${n}` + (n ? ` bbox css x ${css(x0)}..${css(x1)} y ${css(y0)}..${css(y1)}` : ''))
