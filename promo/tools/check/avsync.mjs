#!/usr/bin/env node
// Audio offset between an exported film and the score it was cut to (cross-correlation of the first N seconds, mono 8 kHz).
// usage: avsync.mjs <export.mp4> <score.wav> [seconds]
import { execFileSync } from 'node:child_process'
const [mp4, wav, secs = 12] = [process.argv[2], process.argv[3], +(process.argv[4] || 12)]
const SR = 8000
const pcm = file => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', SR, '-t', String(secs), '-f', 's16le', '-'])
const a = pcm(mp4), b = pcm(wav), n = Math.min(a.length, b.length) / 2 | 0
const A = new Float32Array(n), B = new Float32Array(n)
for (let i = 0; i < n; i++) { A[i] = a.readInt16LE(i * 2); B[i] = b.readInt16LE(i * 2) }
const MAX = Math.round(SR * 0.15) // +-150 ms
let best = [-Infinity, 0]
for (let lag = -MAX; lag <= MAX; lag++) { // lag > 0: export audio is late
  let s = 0
  for (let i = MAX; i < n - MAX; i++) s += A[i] * B[i - lag]
  if (s > best[0]) best = [s, lag]
}
// energy envelope onset check: first sample above 2% of peak in each
const firstHit = x => { const pk = Math.max(...x); for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > pk * 0.02) return i; return -1 }
console.log(`best lag: ${best[1]} samples = ${(best[1] / SR * 1000).toFixed(2)} ms (positive = film audio late); first onset export ${(firstHit(A) / SR * 1000).toFixed(1)} ms, score ${(firstHit(B) / SR * 1000).toFixed(1)} ms; samples compared ${n}`)
