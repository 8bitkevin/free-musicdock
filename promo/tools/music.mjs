// Procedural score + sound design for the Free MusicDock promo. Node port of the old promo's
// synth design (promo/audio/make_bgm.py), re-timed to timeline.mjs: 120 BPM, A minor, 120 BPM grid.
// Usage: node music.mjs [out.wav]
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { clicks, cues, themeColors, FPS, TOTAL_FRAMES } from './timeline.mjs'

const OUT = process.argv[2] || (process.env.FMD_WORK || '/tmp/fmd-promo-work') + '/audio/bgm.wav'
const SR = 44100
const DUR = TOTAL_FRAMES / FPS
const N = Math.round(SR * DUR)
const L = new Float32Array(N), R = new Float32Array(N)
const TAU = Math.PI * 2
const tOf = f => f / FPS
const F1 = 1 / FPS // one frame: sound peaks a frame after its picture

// seeded noise so every render is identical
let seed = 20261213
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const noise = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rnd() * 2 - 1; return a }

const midi = m => 440 * 2 ** ((m - 69) / 12)
const CH = { Am: [57, 60, 64, 69], F: [53, 57, 60, 65], C: [48, 55, 60, 64], G: [55, 59, 62, 67] }
const ROOT = { Am: 33, F: 29, C: 36, G: 31 }
const PROG = ['Am', 'F', 'C', 'G']
const chordAt = t => PROG[Math.floor(t / 2) % 4]
const bars = (t0, t1) => { const out = []; for (let t = Math.ceil(t0 / 2) * 2; t < t1 - 1e-6; t += 2) out.push(t); return out }

// ---------- helpers ----------
function put(sig, t0, gain = 1, pan = 0) {
  const i0 = Math.round(t0 * SR)
  if (i0 >= N) return
  const n = Math.min(sig.length, N - i0)
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4)
  for (let i = 0; i < n; i++) { const v = sig[i] * gain; L[i0 + i] += v * gl; R[i0 + i] += v * gr }
}
function biquad(x, type, fc, q = 0.707) {
  const w0 = TAU * Math.min(fc, SR * 0.45) / SR, alpha = Math.sin(w0) / (2 * q), c = Math.cos(w0)
  const a0 = 1 + alpha, a1 = -2 * c, a2 = 1 - alpha
  let b0, b1, b2
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0 } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0 } else { b0 = alpha; b1 = 0; b2 = -alpha }
  const y = new Float32Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v }
  return y
}
function adsr(n, a, d, s, r) {
  const e = new Float32Array(n), an = Math.max(1, Math.round(a * SR)), dn = Math.max(1, Math.round(d * SR)), rn = Math.min(n, Math.max(1, Math.round(r * SR)))
  const de = Math.min(n, an + dn)
  for (let i = 0; i < Math.min(n, an); i++) e[i] = (i / an) ** 0.6
  for (let i = an; i < de; i++) e[i] = 1 + (s - 1) * ((i - an) / dn)
  e.fill(s, de)
  for (let i = 0; i < rn; i++) e[n - 1 - i] *= (i / rn) ** 0.8
  return e
}

// ---------- instruments ----------
// Bus gains. Measured with bands.sh: with everything at 1.0 the bed was 16 dB heavier below 150 Hz than above
// 2 kHz (inaudible on a phone speaker), so the lows sit lower and the mids and highs carry the mix.
const G = { kick: 0.42, bass: 0.55, impact: 0.5, pad: 2.2, pluck: 2.2, bell: 1.7, snare: 1.7, hat: 1.8, stab: 1.6, tick: 2.2, fx: 1.6 }
function kickSig(dur = 0.5, gain = 1) { const n = Math.round(dur * SR), s = new Float32Array(n); let ph = 0; const click = biquad(noise(n), 'hp', 2500)
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (95 * Math.exp(-t * 18) + 42) / SR; s[i] = (Math.sin(ph) * Math.exp(-t * 9) + click[i] * Math.exp(-t * 400) * 0.35) * gain * G.kick } return s }
function snare(gain = 1, dur = 0.35) {
  const n = Math.round(dur * SR), t = i => i / SR
  const nz = biquad(noise(n), 'hp', 1200), s = new Float32Array(n)
  for (let i = 0; i < n; i++) s[i] = (nz[i] * Math.exp(-t(i) * 16) * 0.8 + Math.sin(TAU * 185 * t(i)) * Math.exp(-t(i) * 28) * 0.5) * gain * G.snare
  return s
}
function hat(gain = 0.12, open = false) {
  const n = Math.round((open ? 0.16 : 0.07) * SR), nz = biquad(noise(n), 'hp', 6500), s = new Float32Array(n)
  for (let i = 0; i < n; i++) s[i] = nz[i] * Math.exp(-i / SR * (open ? 18 : 60)) * gain * G.hat
  return s
}
function bass(freq, dur = 0.42, gain = 1) {
  const n = Math.round(dur * SR), s = new Float32Array(n), e = adsr(n, 0.008, 0.08, 0.55, 0.09)
  for (let i = 0; i < n; i++) { const t = i / SR; s[i] = Math.tanh((Math.sin(TAU * freq * t) * 0.9 + Math.sin(TAU * freq * 2 * t) * 0.18) * 1.4) * e[i] * gain * G.bass }
  return s
}
function pluck(freq, dur = 0.45, gain = 1) {
  const n = Math.round(dur * SR), s = new Float32Array(n)
  for (let i = 0; i < n; i++) { const t = i / SR; s[i] = (Math.sin(TAU * freq * t) * Math.exp(-t * 9) + Math.sin(TAU * freq * 2.01 * t) * Math.exp(-t * 14) * 0.4 + Math.sin(TAU * freq * 3.02 * t) * Math.exp(-t * 20) * 0.18) * gain * G.pluck }
  return s
}
function bell(freq, dur = 2.4, gain = 1) {
  const n = Math.round(dur * SR), s = new Float32Array(n)
  for (const [ratio, amp, dec] of [[1, 1, 1.2], [2.01, 0.45, 2.4], [3.02, 0.22, 4], [4.07, 0.12, 6]]) for (let i = 0; i < n; i++) { const t = i / SR; s[i] += Math.sin(TAU * freq * ratio * t) * amp * Math.exp(-t * dec) }
  for (let i = 0; i < n; i++) s[i] *= gain * G.bell
  return s
}
function pad(freqs, dur, cutoff = 1400, gain = 1) {
  const n = Math.round(dur * SR), s = new Float32Array(n)
  for (const f0 of freqs) for (const det of [-0.0018, 0.0018]) {
    const f = f0 * (1 + det), ph = rnd() * TAU
    for (let i = 0; i < n; i++) { const w = TAU * f * i / SR + ph; s[i] += (Math.sin(w) + Math.sin(2 * w + 0.7) / 2 + Math.sin(3 * w + 1.4) / 3 + Math.sin(4 * w + 2.1) / 4 + Math.sin(5 * w + 2.8) / 5 + Math.sin(6 * w + 3.5) / 6) }
  }
  const k = 1 / (freqs.length * 2), lp = biquad(s, 'lp', cutoff), e = adsr(n, Math.min(1.4, dur * 0.35), 0.4, 0.75, Math.min(1.8, dur * 0.45)), out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = lp[i] * k * e[i] * gain * G.pad
  return out
}
function stab(freqs, dur = 0.4, gain = 1, cutoff = 2600) {
  const n = Math.round(dur * SR), s = new Float32Array(n)
  for (const f of freqs) for (const det of [-0.004, 0.004]) { const ff = f * (1 + det); for (let i = 0; i < n; i++) { const w = TAU * ff * i / SR; s[i] += (Math.sin(w) + Math.sin(2 * w) / 2 + Math.sin(3 * w) / 3 + Math.sin(4 * w) / 4 + Math.sin(5 * w) / 5) } }
  const lp = biquad(s, 'lp', cutoff), e = adsr(n, 0.004, 0.12, 0.35, 0.12), out = new Float32Array(n), k = 1 / (freqs.length * 2)
  for (let i = 0; i < n; i++) out[i] = lp[i] * e[i] * k * gain * G.stab
  return out
}
// band-passed noise with a sweeping centre (RBJ band-pass, coefficients refreshed per 16-sample block
// so it stays stable up high, where the Chamberlin state-variable filter blows up); `shape` maps progress to gain
function sweep(dur, f0, f1, q = 3, gain = 1, shape = p => p * p) {
  const n = Math.round(dur * SR), s = new Float32Array(n), B = 16
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i0 = 0; i0 < n; i0 += B) {
    const fc = f0 * (f1 / f0) ** (i0 / (n - 1)), w0 = TAU * Math.min(fc, SR * 0.4) / SR, alpha = Math.sin(w0) / (2 * q), c = Math.cos(w0), a0 = 1 + alpha
    const a1 = -2 * c / a0, a2 = (1 - alpha) / a0, b0 = alpha / a0
    const end = Math.min(n, i0 + B)
    for (let i = i0; i < end; i++) { const x = rnd() * 2 - 1, y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; s[i] = y * shape(i / (n - 1)) * gain }
  }
  return s
}
const riser = (dur, gain = 0.18) => sweep(dur, 300, 9000, 2.5, gain * G.fx, p => p ** 2.2)
function whoosh(dur = 0.35, gain = 0.22, up = true) {
  const n = Math.round(dur * SR), a = sweep(dur, up ? 400 : 5000, up ? 5000 : 400, 1.6, 1), s = new Float32Array(n)
  for (let i = 0; i < n; i++) { const p = i / (n - 1); s[i] = a[i] * Math.sin(Math.PI * p) ** 2 * gain * G.fx }
  return s
}
function impact(gain = 1, dur = 1.8) {
  const n = Math.round(dur * SR), s = new Float32Array(n)
  let ph = 0
  const crash = biquad(noise(n), 'hp', 3000)
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (70 * Math.exp(-t * 6) + 30) / SR; s[i] = (Math.sin(ph) * Math.exp(-t * 3.2) * 0.9 + crash[i] * Math.exp(-t * 4.5) * 0.25) * gain * G.impact }
  return s
}
// short interface click: a filtered noise tick plus a sine blip whose pitch can rise along a series
function tick(gain = 0.2, pitch = 1, dur = 0.05) {
  const n = Math.round(dur * SR), nz = biquad(noise(n), 'bp', 2600 * pitch, 1.2), s = new Float32Array(n)
  for (let i = 0; i < n; i++) { const t = i / SR; s[i] = (nz[i] * Math.exp(-t * 220) * 0.9 + Math.sin(TAU * 1900 * pitch * t) * Math.exp(-t * 180) * 0.6) * gain * G.tick }
  return s
}

// ---------- arrangement ----------
const HOOK_END = tOf(90), DROP = tOf(150)

// hook: three heavy hits, a pulse underneath, air rising into the app
for (const f of cues.hookHits) { put(impact(0.8, 1.4), tOf(f)); put(kickSig(0.5, 0.6), tOf(f)) }
for (let f = 30; f < 90; f += 7.5) put(hat(0.05), tOf(f), 1, 0.25)
put(riser(2.2, 0.12), tOf(90) - 2.2)
bars(0, HOOK_END).forEach(t => put(pad(CH[chordAt(t)].map(midi), 2, 900, 0.14), t))

// typing: pulse on the beat, a tick per keystroke
for (let f = 90; f < 150; f += 15) put(kickSig(0.5, 0.5), tOf(f))
for (let f = 90; f < 150; f += 7.5) put(hat(0.05), tOf(f), 1, -0.2)
cues.keystrokes.forEach((f, i) => put(tick(0.22, 1 + i * 0.08), tOf(f) + F1))
put(tick(0.3, 1.3, 0.08), tOf(cues.enter) + F1)
put(whoosh(0.5, 0.16, false), tOf(cues.enter) + 0.1)

// main groove: kick every beat, snare on 2 and 4, offbeat hats, bass eighths, pad per bar
function groove(t0, t1, { snareOn = true, arp = false, level = 1 } = {}) {
  for (let t = t0; t < t1 - 1e-6; t += 0.5) {
    const beat = Math.round(t / 0.5)
    put(kickSig(0.5, 0.62 * level), t)
    if (snareOn && beat % 2 === 1) put(snare(0.26 * level), t) // backbeat: beats 2 and 4
    put(hat(0.09 * level), t + 0.25, 1, 0.25)
    put(hat(0.045 * level, true), t + 0.375, 1, -0.2)
  }
  bars(t0, t1).forEach(t => put(pad(CH[chordAt(t)].map(midi), 2, 1900, 0.11 * level), t))
  for (let t = t0; t < t1 - 1e-6; t += 0.5) {
    const root = ROOT[chordAt(t)]
    put(bass(midi(root), 0.42, 0.3 * level), t)
    put(bass(midi(root + 12), 0.3, 0.1 * level), t + 0.25)
  }
  if (arp) {
    const pat = [0, 2, 1, 3, 2, 0, 3, 1]
    let k = 0
    for (let t = t0; t < t1 - 1e-6; t += 0.25, k++) { const notes = CH[chordAt(t)]; put(pluck(midi(notes[pat[k % 8]] + 12), 0.5, 0.1 * level), t, 1, k % 2 ? 0.45 : -0.45) }
  }
}

// results land on the beat: the groove drops in
put(impact(0.75), DROP)
groove(DROP, 9.0) // results, source tabs
groove(9.0, tOf(540), { arp: true }) // song lists, double-click, dock

// the song starts: a stab on the double-click, bells carry the "now playing" moment
put(stab(CH.Am.map(m => midi(m + 12)), 0.5, 0.5), tOf(450) + F1)
for (const [f, m] of [[480, 81], [510, 84], [540, 88], [570, 86], [600, 84], [660, 81]]) put(bell(midi(m), 2.6, 0.1), tOf(f), 1, 0.15)

// play detail: the music steps back for the lyrics
for (let t = tOf(540); t < tOf(744) - 1e-6; t += 2) {
  put(kickSig(0.55, 0.5), t)
  put(hat(0.05), t + 0.5, 1, 0.2)
  put(hat(0.04), t + 1.5, 1, -0.2)
  put(bass(midi(ROOT[chordAt(t)]), 1.4, 0.2), t)
}
bars(tOf(540), tOf(744)).forEach(t => put(pad(CH[chordAt(t)].map(midi), 2, 1300, 0.13), t))
cues.lyricLines.forEach((f, i) => put(tick(0.12, 1.25 + i * 0.1, 0.07), tOf(f) + F1))

// equalizer: four presets climb, then a snare roll into the themes
groove(tOf(744), tOf(849), { level: 0.85 })
for (let i = 0; i < 10; i++) { const t = tOf(825) + i * 0.125; put(snare(0.07 + i * 0.02), t) } // roll 27.0 - 28.25 s

// themes: full groove, a chord stab per colour, a sparkle run as the swatches pop in
groove(tOf(849), tOf(1071), { arp: true, level: 1 })
themeColors.forEach((c, i) => put(stab(CH[PROG[i % 4]].map(m => midi(m + 12)), 0.45, 0.42), tOf(c.f) + F1))

// cover wall and end card: one riser into the mark, then ring out
const WALL = tOf(1077), ICON = tOf(cues.iconLand)
put(impact(1.0, 2.2), WALL)
put(kickSig(0.6, 0.5), WALL)
bars(WALL, ICON).forEach(t => put(pad(CH[chordAt(t)].map(midi), 2, 1500, 0.16), t))
put(riser(ICON - tOf(1116), 0.2), tOf(1116))
put(impact(1.5, 3), ICON) // the mark lands: the one riser-into-impact of the film
put(kickSig(0.6, 0.7), ICON)
put(pad([45, 57, 60, 64, 67, 71].map(midi), DUR - ICON, 1500, 0.2), ICON) // Am9, rings out under the end card
for (const [f, m] of [[1185, 76], [1215, 81], [1245, 84], [1272, 83]]) put(bell(midi(m), 3, 0.085), tOf(f), 1, 0.1)
for (const t of [39.5, 40.5]) put(kickSig(0.5, 0.3), t)

// ---------- sound effects on visible actions ----------
let sweepIdx = 0
for (const c of clicks) {
  const t = tOf(c.f) + F1
  if (c.f >= 165 && c.f <= 240) put(tick(0.24, 1 + 0.12 * sweepIdx++), t) // the six source tabs climb
  else if (c.kind === 'dblclick') { put(tick(0.26, 1.1), t); put(tick(0.26, 1.25), t + 0.09) }
  else put(tick(0.2, 1 + rnd() * 0.15), t)
}
// swatches pop in one by one: a fast ascending run
for (let i = 0; i < 10; i++) put(pluck(midi(76 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22][i]), 0.3, 0.09), tOf(900) + 0.06 * i, 1, i % 2 ? 0.4 : -0.4)
put(whoosh(0.3, 0.2, true), tOf(90)) // app whips in
put(whoosh(0.22, 0.17, true), tOf(276)) // page whip
put(whoosh(0.45, 0.1, false), tOf(cues.scrolls[0])) // song-list page scrolls down
put(whoosh(0.22, 0.12, true), tOf(cues.scrolls[1])) // and flicks back to the top
put(whoosh(0.5, 0.14, false), tOf(552)) // play detail slides in
put(whoosh(0.26, 0.16, false), tOf(849)) // zoom out of the equalizer
put(whoosh(0.45, 0.26, true), tOf(1077) - 0.3) // zoom through the swatch
put(whoosh(0.5, 0.2, false), tOf(1140)) // covers collapse

// ---------- mix: ping-pong delay, room taps, master ----------
function pingpong(ms, fb, mix) {
  const d = Math.round(SR * ms / 1000), ol = Float32Array.from(L), or = Float32Array.from(R)
  for (let i = d; i < N; i++) { ol[i] += or[i - d] * fb; or[i] += ol[i - d] * fb }
  for (let i = 0; i < N; i++) { L[i] = L[i] * (1 - mix) + ol[i] * mix; R[i] = R[i] * (1 - mix) + or[i] * mix }
}
pingpong(375, 0.22, 0.14)
pingpong(250, 0.12, 0.08)
for (const [ms, g] of [[37, 0.1], [73, 0.08], [121, 0.06], [191, 0.045], [263, 0.03]]) {
  const d = Math.round(SR * ms / 1000), wl = new Float32Array(N), wr = new Float32Array(N)
  for (let i = d; i < N; i++) { wl[i] = R[i - d]; wr[i] = L[i - d] }
  for (let i = 0; i < N; i++) { L[i] += wl[i] * g; R[i] += wr[i] * g }
}
const DRIVE = 1.8 // soft-clips the summed bed so the mix lands near -15 LUFS at a -2.05 dBFS peak
const fadeIn = Math.round(0.02 * SR), fadeOut = Math.round(2.4 * SR)
for (let i = 0; i < N; i++) {
  let g = i < fadeIn ? i / fadeIn : 1
  if (i > N - fadeOut) g *= ((N - i) / fadeOut) ** 1.4
  L[i] = Math.tanh(L[i] * DRIVE * g) / Math.tanh(DRIVE)
  R[i] = Math.tanh(R[i] * DRIVE * g) / Math.tanh(DRIVE)
}
let peak = 0
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
const norm = 10 ** (-2.05 / 20) / peak // leaves the true peak under -1 dBTP
const pcm = Buffer.alloc(N * 4)
for (let i = 0; i < N; i++) { pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * norm)) * 32767), i * 4); pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * norm)) * 32767), i * 4 + 2) }
const head = Buffer.alloc(44)
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12)
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34)
head.write('data', 36); head.writeUInt32LE(pcm.length, 40)
mkdirSync(path.dirname(OUT), { recursive: true })
writeFileSync(OUT, Buffer.concat([head, pcm]))
let sum = 0
for (let i = 0; i < N; i++) sum += L[i] ** 2 + R[i] ** 2
console.log(`wrote ${OUT}: ${DUR}s, pre-normalisation peak ${peak.toFixed(3)}, rms ${Math.sqrt(sum / (2 * N)).toFixed(4)}`)
