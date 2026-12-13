#!/usr/bin/env node
// Which source moment does film frame k of a pre-sped clip show?  Extracts 60 fps index 2k and matches it against the
// recording frames near the expected time.  usage: cmp.mjs <video> <recDir> <k,k,...> <tau0> <rate> [window seconds]
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
const [video, d, ks, tau0, rate] = [process.argv[2], process.argv[3], process.argv[4].split(',').map(Number), +process.argv[5], +process.argv[6]]
const win = +(process.argv[7] || 0.06)
const frames = JSON.parse(readFileSync(d + '/meta.json', 'utf8')).frames
const S = 4, W = Math.round(3606 / S), H = Math.round(2328 / S)
const gray = file => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 })
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }
const tmp = mkdtempSync(path.join(tmpdir(), 'cmp-'))
for (const k of ks) {
  const out = path.join(tmp, `f${k}.png`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-vf', `select='eq(n,${2 * k})'`, '-frames:v', '1', '-update', '1', out])
  const a = gray(out)
  const expect = tau0 + k / 30 * rate
  let best = [Infinity, null]
  for (const f of frames) { if (f[0] < expect - win || f[0] > expect + win) continue; const v = diff(a, gray(path.join(d, 'frames', f[1]))); if (v < best[0]) best = [v, f] }
  const staticRef = frames.filter(f => f[0] <= expect - 1e-6).at(-1)
  console.log(`k=${k}  expect tau=${expect.toFixed(3)}  best=${best[1] ? best[1][0].toFixed(3) + ' (' + best[1][1] + ')' : '-'}  bestDiff=${best[0].toFixed(2)}  diffAtFrameBeforeExpect=${diff(a, gray(path.join(d, 'frames', staticRef[1]))).toFixed(2)}`)
}
rmSync(tmp, { recursive: true, force: true })
