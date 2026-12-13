// Generates index.html for the Free MusicDock promo (real-UI cut) into the given project dir.
// Usage: node build.mjs [projectDir] [--link]   (--link wires assets/ to the managed OpenMotion project)
// Env: FMD_WORK (scratch folder), OPENMOTION_PROJECT (project folder under openmotion-data/projects)
import { writeFileSync, mkdirSync, existsSync, symlinkSync, copyFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { clips, clicks, captions, themeColors, pointerPath, sped, SRC, FPS } from './timeline.mjs'

// $FMD_WORK is the scratch folder (clips, audio, the local project copy); $OPENMOTION_PROJECT is the OpenMotion project
// folder that holds the imported assets index.html refers to by asset id.
const WORK = process.env.FMD_WORK || '/tmp/fmd-promo-work'
const MANAGED = process.env.OPENMOTION_PROJECT || '/Users/kevin/.local/share/openmotion-data/projects/786884e8-b8d1-44f2-be14-426aea5f2b32'
const args = process.argv.slice(2)
const PROJ = args.find(a => !a.startsWith('--')) || WORK + '/proj'
// seconds, cut to 4 decimals. Always rounded down: a clip's data-start must not sit above its first frame's time,
// or the runtime computes a negative media time for that frame and shows the clip empty (seen at frame 161).
const sec = f => (Math.floor(f / FPS * 1e4 + 1e-7) / 1e4).toFixed(4)
const r2 = n => Math.round(n * 100) / 100

const A = 'assets/imported/'
const IMG = {
  sheet: A + '02764f77-7b02-40c8-98a7-f70adb140e3b.png',
  hero: A + '328ebd50-59d0-4a85-b9a1-057dcf7a3351.png',
  icon: A + 'adf05939-68ba-4e70-a28e-032470d66177.png',
  wordmark: A + '00aa5b3c-29d0-44f1-bc83-fb368b9502c2.png',
}
const SCORE = A + 'c2c5d00c-d080-45f0-9601-ab5a1a6a4244.wav' // procedural score + sound effects, cut to this timeline
const LOCAL_CLIPS = WORK + '/clips' // where speedups.mjs writes the fast-forward clips
const CAPS_START = 150 // frame; the captions sub-composition spans every caption
const END_START = 1146 // 38.2 s

// ---------- camera: CSS point (cx,cy) of the 1202x776 app window lands at frame point (fx,fy) ----------
const V = (cx, cy, s, fx = 960, fy = 540) => ({ x: r2(fx - cx * s), y: r2(fy - cy * s), scale: s })
const W = V(0, 0, 1.05, 329, 56) // whole window
const CA = V(613, 150, 2.8) // search box
const CB = V(425, 200, 2.8) // source tabs + first rows
const G = V(601, 400, 1.6) // song-list grid
const C = V(200, 300, 2.4) // playlist card
const R = V(700, 200, 2.2) // hero row
const DK = V(600, 640, 2) // player dock
const L = V(602, 330, 1.6) // cover + lyrics
const EB = V(720, 640, 2) // dock, EQ button
const EQ = V(802, 330, 2.4) // equalizer panel
const TH = V(740, 430, 2.2) // theme grid
const Z = V(425.5, 416, 28) // zoom through the green swatch (fill measured in the footage): its fill becomes the next frame

// [frame, durationFrames, target, ease]
const camMoves = [
  [141, 8, CB, 'power3.inOut'], // Enter: whip over to the source tabs
  [150, 2, V(425, 200, 2.97), 'power2.out'], // results land: punch
  [152, 8, CB, 'power2.out'], // settle
  [251, 10, W, 'power2.inOut'], // zoom out: aggregated results
  [272, 4, { x: W.x - 120, y: W.y, scale: W.scale }, 'power2.in'], // whip out
  [312, 18, G, 'power2.inOut'], // push to the grid as the pointer darts over it
  [366, 6, C, 'power3.out'], // push on the card
  [372, 17, W, 'power2.inOut'], // pull back: the playlist has opened
  [432, 9, R, 'power3.in'], // punch to the row
  [454, 16, DK, 'power2.inOut'], // down to the dock
  [526, 15, W, 'power2.inOut'], // back out for the slide-in
  [567, 20, L, 'power2.inOut'], // cover + lyrics
  [729, 15, EB, 'power2.inOut'], // EQ button
  [757, 18, EQ, 'power2.inOut'], // equalizer panel
  [845, 18, W, 'power2.inOut'], // zoom out (dialog dismissed on the way)
  [897, 21, TH, 'power2.inOut'], // theme grid
  [1059, 8, V(425.5, 416, 6), 'power2.inOut'], // track to the green swatch
  [1067, 12, Z, 'power2.in'], // zoom through it -> cover wall
]
// A move whose start is stated outright: [frame, durationFrames, from, to, ease]. The whip-in jumps across the cut
// (the clip changes under it), so a plain `to` would lazily capture the wrong start.
const camJumps = [
  [276, 8, { x: W.x + 120, y: W.y, scale: W.scale }, W, 'power3.out'], // whip in
]
const camBlurs = [ // [frame, durationFrames, from, to, ease]
  [90, 8, 22, 0, 'power3.out'],
  [141, 3, 0, 14, 'power1.in'],
  [144, 5, 14, 0, 'power2.out'],
  [272, 4, 0, 16, 'power1.in'],
  [276, 8, 16, 0, 'power2.out'],
  [845, 4, 0, 10, 'power1.in'],
  [849, 14, 10, 0, 'power2.out'],
]

// ---------- cursor: [startFrame, endFrame, x, y] in app CSS px ----------
const curMoves = [
  [91, 95, 633, 38], [157, 164, 160, 94], [174, 178, 236, 94], [189, 193, 309, 94], [204, 208, 389, 94],
  [219, 223, 471, 94], [234, 238, 547, 94], [359, 365, 216, 270], [429, 447, 650, 188],
  [527, 544, 162, 722], [730, 748, 843, 695], [774, 779, 686, 407], [789, 794, 736, 407], [804, 809, 836, 407],
  [819, 824, 786, 407], [838, 854, 52, 729], [880, 899, 507, 427], [916, 929, 520, 427], [948, 959, 708, 427],
  [978, 989, 990, 427], [1008, 1019, 802, 427], [1037, 1049, 426, 427],
]
const presses = clicks.flatMap(c => c.kind === 'dblclick'
  ? [[c.f - 3, 1, 2], [c.f + 1, 0, 4]]
  : [[c.f - 2, 1, 1.5], [c.f, 0, 3.6]])

// ---------- cover wall: 36 real playlist covers on a jittered grid ----------
const lcg = seed => { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 }
const rnd = lcg(20261213)
const cards = []
const skip = new Set([3, 14, 22, 37])
for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) {
  const i = r * 8 + c
  if (skip.has(i)) continue
  const edge = r === 0 || r === 4 || c === 0 || c === 7
  const size = Math.round(226 + rnd() * 62 + (edge ? 46 : 0))
  const x = Math.round(-250 + 150 + c * 304 + (rnd() - 0.5) * 64)
  const y = Math.round(-200 + 145 + r * 296 + (rnd() - 0.5) * 60)
  const layer = size < 262 ? 0 : size < 294 ? 1 : 2
  const d = Math.min(1, Math.hypot(x - 960, y - 540) / 1100)
  cards.push({ i, x, y, size, layer, d: +d.toFixed(3), drift: [-34, -82, -148][layer], dy: [8, 18, 30][layer] })
}

const variables = [
  { id: 'brand', type: 'color', label: '品牌色', default: '#4DAF7C' },
  { id: 'ink', type: 'color', label: '底色', default: '#0E1116' },
  { id: 'url', type: 'string', label: '下载地址', default: 'github.com/8bitkevin/free-musicdock' },
  ...captions.map(c => ({ id: c.varId, type: 'string', label: `字幕：${c.text}`, default: c.text })),
  { id: 'hook1', type: 'string', label: '开场一', default: '大音源' },
  { id: 'hook2', type: 'string', label: '开场二', default: '个播放器' },
  { id: 'hook3', type: 'string', label: '开场三', default: '元 · 开源' },
]

const css = `
@font-face{font-family:"FMD Han";src:local("PingFangSC-Semibold"),local("PingFang SC Semibold"),local("Hiragino Sans GB W6"),local("Microsoft YaHei Bold");font-weight:600}
@font-face{font-family:"FMD Han";src:local("PingFangSC-Medium"),local("PingFang SC Medium"),local("Hiragino Sans GB W3");font-weight:500}
html,body{margin:0;background:#000}
#main{position:relative;width:1920px;height:1080px;overflow:hidden;background:var(--ink,#0E1116);font-family:"FMD Han","Noto Sans JP",sans-serif;color:#F4F6FA}
#bg{position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 0%,#171C23 0%,#0E1116 56%,#0A0D11 100%)}
#glow-a{position:absolute;left:700px;top:-570px;width:1500px;height:1500px;border-radius:50%;background:#4DAF7C;filter:blur(220px);opacity:.2}
#glow-b{position:absolute;left:-270px;top:330px;width:1300px;height:1300px;border-radius:50%;background:#2C6E8F;filter:blur(240px);opacity:.18}
#ambient{position:absolute;inset:0;z-index:30;box-shadow:inset 0 0 190px 24px rgba(77,175,124,0);pointer-events:none}
#vignette{position:absolute;inset:0;background:radial-gradient(80% 70% at 50% 46%,rgba(0,0,0,0) 55%,rgba(0,0,0,.42) 100%)}
#stage{position:absolute;inset:0;opacity:0}
#cam{position:absolute;left:0;top:0;width:1202px;height:776px;transform-origin:0 0}
#screen{position:absolute;inset:0;border-radius:14px;overflow:hidden;background:#EAEFF5;box-shadow:0 40px 110px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.09)}
#screen video{position:absolute;left:0;top:0;width:1202px;height:776px;object-fit:cover;visibility:hidden}
#caps{position:absolute;inset:0;z-index:40}
.cap-in{position:absolute;left:0;right:0;top:900px;margin:auto;width:max-content;height:68px;display:flex;align-items:center;gap:16px;padding:0 34px 0 26px;border-radius:34px;background:rgba(14,17,22,.84);border:1px solid rgba(255,255,255,.1);font-size:38px;font-weight:600;letter-spacing:.06em;white-space:nowrap;opacity:0}
.cap-left{margin:auto auto auto 200px}
.cap-in i{display:block;width:14px;height:14px;border-radius:4px;background:var(--brand,#4DAF7C)}
#hook{position:absolute;inset:0;z-index:50}
.hook-in{position:absolute;left:0;right:0;top:150px;height:720px;margin:auto;width:max-content;display:flex;align-items:flex-end;gap:60px;opacity:0}
.hook-line{position:absolute;left:0;right:0;top:539px;height:2px;background:linear-gradient(90deg,rgba(77,175,124,0),rgba(77,175,124,.9) 30%,rgba(77,175,124,.9) 70%,rgba(77,175,124,0));opacity:0}
.hook-digit{font-family:Inter,sans-serif;font-weight:900;font-size:720px;line-height:.78;letter-spacing:-.02em;color:var(--brand,#4DAF7C)}
.hook-label{font-size:96px;font-weight:600;line-height:1;white-space:nowrap;padding-bottom:92px;letter-spacing:.04em}
#flood{position:absolute;inset:0;z-index:55;background:#6CB083;opacity:0}
#wall{position:absolute;inset:0;z-index:60}
.card{position:absolute;left:0;top:0;border-radius:18px;background-image:url(${IMG.sheet});background-repeat:no-repeat;box-shadow:0 22px 60px rgba(0,0,0,.5);opacity:0}
#end{position:absolute;inset:0;z-index:70}
#end-in{position:absolute;inset:0}
#ring{position:absolute;left:810px;top:320px;width:300px;height:300px;border-radius:50%;border:3px solid var(--brand,#4DAF7C);opacity:0}
#hero{position:absolute;left:750px;top:260px;width:420px;height:420px;border-radius:46px;object-fit:cover;box-shadow:0 40px 120px rgba(0,0,0,.6);opacity:0}
#icon-tile{position:absolute;left:810px;top:320px;width:300px;height:300px;border-radius:16.3%;overflow:hidden;box-shadow:0 40px 120px rgba(0,0,0,.6);opacity:0}
#icon-tile img{display:block;width:300px;height:300px}
#wordmark{position:absolute;left:521px;top:406px;width:1094px;height:130px;opacity:0}
#tagline{position:absolute;left:0;right:0;top:618px;text-align:center;font-size:40px;font-weight:500;letter-spacing:.14em;color:#C5CCD6;white-space:nowrap;opacity:0}
#url{position:absolute;left:0;right:0;top:712px;text-align:center;font-family:"JetBrains Mono",monospace;font-weight:700;font-size:34px;letter-spacing:.02em;color:var(--brand,#4DAF7C);white-space:nowrap;opacity:0}
#cursor{position:absolute;left:0;top:0;width:0;height:0;opacity:0;z-index:80}
#cursor svg{position:absolute;left:-5px;top:-3px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.35))}
`

const videoTags = clips.map(c => `        <video id="${c.id}" class="clip" data-start="${sec(c.start)}" data-duration="${sec(c.duration)}" data-media-start="${c.mediaStart.toFixed(4)}"${c.rate ? ` data-playback-rate="${c.rate}"` : ''} data-track-index="1" muted playsinline preload="auto" src="${c.src}"></video>`).join('\n')

const capTags = captions.map(c => `      <div class="cap-in${c.pos === 'left' ? ' cap-left' : ''}" id="${c.id}"><i></i><span data-var-text="${c.varId}">${c.text}</span></div>`).join('\n')

const hook = [
  ['hook-1', '5', 'hook1', '大音源'],
  ['hook-2', '1', 'hook2', '个播放器'],
  ['hook-3', '0', 'hook3', '元 · 开源'],
].map(([id, digit, v, label]) => `      <div class="hook-in" id="${id}"><span class="hook-digit">${digit}</span><span class="hook-label" data-var-text="${v}">${label}</span></div>`).join('\n')

const cardTags = cards.map(c => {
  const k = c.size / 256
  return `    <div class="card" id="card-${c.i}" style="width:${c.size}px;height:${c.size}px;margin:${-c.size / 2}px 0 0 ${-c.size / 2}px;background-size:${r2(2048 * k)}px ${r2(1280 * k)}px;background-position:${-Math.round((c.i % 8) * 256 * k)}px ${-Math.round(Math.floor(c.i / 8) * 256 * k)}px;z-index:${c.layer + 1}"></div>`
}).join('\n')

const capsEnd = Math.max(...captions.map(c => c.start + c.duration))
const END_DUR = 1290 - END_START

// Theme-tinted light around the frame edge; visible even when the app window fills the frame.
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})` }
const ambient = (hex, a) => `inset 0 0 190px 24px ${rgba(hex, a)}`
const ambientTweens = [
  `tl.to('#ambient', { boxShadow: '${ambient('#4DAF7C', 0.2)}', duration: 0.3, ease: 'power2.out' }, ${sec(921)});`,
  ...themeColors.map(t => `tl.to('#ambient', { boxShadow: '${ambient(t.hex, 0.2)}', duration: 0.35, ease: 'power2.inOut' }, ${sec(t.f + 3)});`),
  `tl.to('#ambient', { boxShadow: '${ambient('#4DAF7C', 0)}', duration: 0.3, ease: 'power2.inOut' }, ${sec(1065)});`,
]

const html = `<!doctype html>
<html lang="zh-CN" data-composition-variables='${JSON.stringify(variables)}'>
<head>
<meta charset="utf-8">
<title>Free MusicDock 宣传片 · 真实 UI 版</title>
<script src="assets/gsap.min.js"></script>
<style>${css}</style>
</head>
<body>
<div id="main" data-composition-id="main" data-start="0" data-duration="43" data-width="1920" data-height="1080" data-fps="30">
  <div id="bg" data-layout-ignore>
    <div id="glow-a"></div>
    <div id="glow-b"></div>
  </div>
  <div id="vignette" data-layout-ignore></div>
  <div id="ambient" data-layout-ignore></div>

  <!-- 真实应用窗口：${clips.length} 段真实录屏，摄像机在 #cam 上推拉 -->
  <div id="stage" data-layout-allow-overflow>
    <div id="cam">
      <div id="screen">
${videoTags}
      </div>
    </div>
  </div>

  <!-- 字幕 -->
  <div id="caps" data-composition-id="caps" data-start="${sec(CAPS_START)}" data-duration="${sec(capsEnd - CAPS_START)}" data-track-kind="captions" data-track-index="4" data-width="1920" data-height="1080" data-layout-allow-occlusion>
${capTags}
  </div>

  <!-- 开场：5 / 1 / 0 -->
  <div id="hook" data-composition-id="hook" data-start="0" data-duration="3" data-track-kind="graphics" data-track-index="2" data-width="1920" data-height="1080" data-layout-allow-overflow>
      <div class="hook-line" id="hook-line"></div>
${hook}
  </div>

  <div id="flood" data-layout-ignore></div>
  <!-- 封面墙：36 张真实歌单封面 -->
  <div id="wall" data-layout-allow-overflow data-layout-ignore>
${cardTags}
  </div>

  <!-- 定版 -->
  <div id="end" data-composition-id="end" data-start="${sec(END_START)}" data-duration="${sec(END_DUR)}" data-track-kind="graphics" data-track-index="3" data-width="1920" data-height="1080">
    <div id="end-in">
      <div id="ring" data-layout-ignore></div>
      <img id="hero" src="${IMG.hero}" alt="">
      <div id="icon-tile"><img src="${IMG.icon}" alt=""></div>
      <img id="wordmark" src="${IMG.wordmark}" alt="Free MusicDock">
      <div id="tagline">Windows · macOS · 开源</div>
      <div id="url" data-var-text="url">github.com/8bitkevin/free-musicdock</div>
    </div>
  </div>

  <!-- 配乐与音效：与画面共用同一张时间轴表 -->
  <audio id="score" class="clip" src="${SCORE}" data-start="0" data-duration="43" data-volume="1" data-track-index="5"></audio>

  <!-- 指针：位置来自录屏时的真实点击坐标 -->
  <div id="cursor" data-layout-ignore data-motion-blur="off">
    <svg width="46" height="58" viewBox="0 0 23 29"><path d="M2 1.5 L2 22.6 L7.4 17.9 L10.6 25.3 L14.3 23.6 L11.2 16.6 L18.4 16.2 Z" fill="#fff" stroke="#0E1116" stroke-width="1.7" stroke-linejoin="round"/></svg>
  </div>
</div>

<script>
// ---------- 主时间轴：背景、摄像机、指针、封面墙 ----------
(() => {
  const tl = gsap.timeline({ paused: true });
  const cur = { x: 700, y: 96, o: 0, p: 0 };
  const camEl = document.getElementById('cam');
  const curEl = document.getElementById('cursor');

  tl.set('#cam', { x: ${CA.x}, y: ${CA.y}, scale: ${CA.scale} }, 0);
${camMoves.map(([f, d, v, e]) => `  tl.to('#cam', { x: ${v.x}, y: ${v.y}, scale: ${v.scale}, duration: ${sec(d)}, ease: '${e}' }, ${sec(f)});`).join('\n')}
  ${camJumps.map(([f, d, a, b, e]) => `  tl.fromTo('#cam', { x: ${a.x}, y: ${a.y}, scale: ${a.scale} }, { x: ${b.x}, y: ${b.y}, scale: ${b.scale}, duration: ${sec(d)}, ease: '${e}', immediateRender: false }, ${sec(f)});`).join('\n')}
${camBlurs.map(([f, d, a, b, e]) => `  tl.fromTo('#cam', { filter: 'blur(${a}px)' }, { filter: 'blur(${b}px)', duration: ${sec(d)}, ease: '${e}', immediateRender: false }, ${sec(f)});`).join('\n')}
  tl.fromTo('#stage', { opacity: 0 }, { opacity: 1, duration: 0.0667, ease: 'none' }, ${sec(90)});
  tl.to('#stage', { opacity: 0, duration: 0.1333, ease: 'none' }, ${sec(1078)});

  tl.fromTo(cur, { o: 0 }, { o: 1, duration: 0.1, ease: 'none' }, ${sec(90)});
  tl.to(cur, { o: 0, duration: 0.2, ease: 'power1.out' }, ${sec(1059)});
  // the page cuts under the whip: the pointer fades out on the old page and is already on the nav item of the new one
  tl.to(cur, { o: 0, duration: 0.1, ease: 'none' }, ${sec(273)});
  tl.set(cur, { x: 52, y: 223 }, ${sec(276)});
  tl.to(cur, { o: 1, duration: 0.0667, ease: 'none' }, ${sec(276.5)});
  ${curMoves.map(([a, b, x, y]) => `  tl.to(cur, { x: ${x}, y: ${y}, duration: ${sec(b - a)}, ease: 'power2.out' }, ${sec(a)});`).join('\n')}
  // one frame per waypoint: the pointer rides the recorded path, so it stays over the cards the footage shows hovered
  ${pointerPath.map(([f, x, y]) => `  tl.to(cur, { x: ${x}, y: ${y}, duration: 0.0333, ease: 'none' }, ${sec(f - 1)});`).join('\n')}
${presses.map(([f, p, d]) => `  tl.to(cur, { p: ${p}, duration: ${sec(d)}, ease: '${p ? 'power2.in' : 'power2.out'}' }, ${sec(f)});`).join('\n')}
  const draw = () => {
    const s = gsap.getProperty(camEl, 'scale');
    const fx = cur.x * s + gsap.getProperty(camEl, 'x');
    const fy = cur.y * s + gsap.getProperty(camEl, 'y');
    curEl.style.opacity = cur.o;
    curEl.style.transform = 'translate(' + fx + 'px,' + fy + 'px) scale(' + (1 - 0.18 * cur.p) + ')';
  };
  tl.eventCallback('onUpdate', draw);

${themeColors.map(t => `  tl.to('#glow-a', { backgroundColor: '${t.hex}', duration: 0.4, ease: 'power2.inOut' }, ${sec(t.f + 3)});`).join('\n')}
${ambientTweens.map(l => '  ' + l).join('\n')}

  const cards = [${cards.map(c => `{i:${c.i},x:${c.x},y:${c.y},d:${c.d},drift:${c.drift},dy:${c.dy}}`).join(',')}];
  for (const c of cards) {
    const el = '#card-' + c.i;
    tl.fromTo(el, { x: 960, y: 540, scale: 0.3, opacity: 0 }, { x: c.x, y: c.y, scale: 1, opacity: 1, duration: 0.6, ease: 'power3.out' }, +(35.93 + c.d * 0.18).toFixed(4));
    tl.to(el, { x: c.x + c.drift, y: c.y + c.dy, duration: 1.4, ease: 'sine.inOut' }, 36.6);
    tl.to(el, { x: 960, y: 540, scale: 0.05, opacity: 0, duration: 0.55, ease: 'power3.in' }, +(38.0 + (1 - c.d) * 0.06).toFixed(4));
  }
  tl.fromTo('#flood', { opacity: 0 }, { opacity: 1, duration: 0.15, ease: 'power1.in', immediateRender: false }, ${sec(1075.5)});
  tl.to('#flood', { opacity: 0, duration: 0.4, ease: 'power2.inOut' }, ${sec(1083)});
  tl.to(['#glow-a', '#glow-b'], { opacity: 0.05, duration: 0.4, ease: 'power2.inOut' }, ${sec(1278)});

  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
})();

// ---------- 开场 5 / 1 / 0（0–3 秒，本地时钟） ----------
(() => {
  const tl = gsap.timeline({ paused: true });
  tl.set('#hook-1', { opacity: 1 }, 0);
  tl.fromTo('#hook-line', { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.1333, ease: 'power3.out' }, 0);
  tl.to('#hook-line', { opacity: 0, duration: 0.3, ease: 'power2.out' }, 0.1333);
  tl.fromTo('#hook-1', { scale: 1.06 }, { scale: 1, duration: 0.3, ease: 'power2.out' }, 0);
  tl.to('#hook-1', { x: -260, opacity: 0, filter: 'blur(18px)', duration: 0.1, ease: 'power3.in' }, 1); // leaves as the next card lands
  tl.fromTo('#hook-line', { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.1333, ease: 'power3.out', immediateRender: false }, 1);
  tl.to('#hook-line', { opacity: 0, duration: 0.3, ease: 'power2.out' }, 1.1333);
  tl.fromTo('#hook-2', { scale: 1.28, opacity: 0, filter: 'blur(22px)' }, { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.1333, ease: 'power3.out' }, 1);
  tl.to('#hook-2', { y: -140, opacity: 0, filter: 'blur(18px)', duration: 0.1, ease: 'power3.in' }, 2);
  tl.fromTo('#hook-line', { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.1333, ease: 'power3.out', immediateRender: false }, 2);
  tl.to('#hook-line', { opacity: 0, duration: 0.3, ease: 'power2.out' }, 2.1333);
  tl.fromTo('#hook-3', { clipPath: 'inset(0% 100% 0% 0%)', opacity: 0, filter: 'blur(14px)' }, { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, filter: 'blur(0px)', duration: 0.2333, ease: 'power3.out' }, 2);
  tl.to('#hook-3', { scale: 1.18, opacity: 0, filter: 'blur(18px)', duration: 0.2333, ease: 'power3.in' }, 2.7667);
  window.__timelines['hook'] = tl;
})();

// ---------- 字幕（本地时钟从 ${sec(CAPS_START)} 秒起） ----------
(() => {
  const tl = gsap.timeline({ paused: true });
${captions.map(c => `  tl.fromTo('#${c.id}', { opacity: 0, y: 26, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.3, ease: 'power3.out' }, ${sec(c.start - CAPS_START)});
  tl.to('#${c.id}', { opacity: 0, y: -12, filter: 'blur(8px)', duration: 0.2, ease: 'power2.in' }, ${sec(c.start + c.duration - CAPS_START - 8)});`).join('\n')}
  window.__timelines['caps'] = tl;
})();

// ---------- 定版（本地时钟从 ${sec(END_START)} 秒起） ----------
(() => {
  const tl = gsap.timeline({ paused: true });
  tl.fromTo('#hero', { scale: 0.3, opacity: 0, y: 40 }, { scale: 1, opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' }, ${sec(1152 - END_START)});
  tl.to('#hero', { rotationY: 90, duration: 0.15, ease: 'power2.in' }, ${sec(1159.5 - END_START)});
  tl.set('#hero', { opacity: 0 }, ${sec(1164 - END_START)});
  tl.fromTo('#icon-tile', { rotationY: -90, opacity: 0 }, { rotationY: 0, opacity: 1, duration: 0.2, ease: 'power2.out' }, ${sec(1164 - END_START)});
  tl.to('#icon-tile', { scaleX: 1.09, scaleY: 0.9, duration: 0.0667, ease: 'power1.in' }, ${sec(1170 - END_START)});
  tl.to('#icon-tile', { scaleX: 1, scaleY: 1, duration: 0.2667, ease: 'back.out(2.5)' }, ${sec(1172 - END_START)});
  tl.fromTo('#ring', { scale: 0.5, opacity: 0.85 }, { scale: 3.4, opacity: 0, duration: 0.5667, ease: 'power2.out', immediateRender: false }, ${sec(1170 - END_START)});
  tl.to('#icon-tile', { x: -560, scale: 0.5667, duration: 0.5, ease: 'power3.inOut' }, ${sec(1185 - END_START)});
  tl.fromTo('#wordmark', { clipPath: 'inset(0% 100% 0% 0%)', x: -50, opacity: 0 }, { clipPath: 'inset(0% 0% 0% 0%)', x: 0, opacity: 1, duration: 0.4667, ease: 'power3.out' }, ${sec(1192.5 - END_START)});
  tl.fromTo('#tagline', { opacity: 0, y: 16, filter: 'blur(10px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.3, ease: 'power3.out' }, ${sec(1206 - END_START)});
  tl.fromTo('#url', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, ${sec(1215 - END_START)});
  tl.to('#end-in', { opacity: 0, duration: 0.4, ease: 'power2.inOut' }, ${sec(1278 - END_START)});
  window.__timelines['end'] = tl;
})();
</script>
</body>
</html>
`

// HTML attributes in single quotes. The file is handed to OpenMotion as one JSON string, so every double quote in a
// tag is one more escape on the way; values that are already single-quoted (the variables JSON) are left alone.
const singleQuoteAttrs = src => {
  let out = '', i = 0
  while (i < src.length) {
    const open = src.indexOf('<', i)
    if (open < 0) { out += src.slice(i); break }
    out += src.slice(i, open)
    if (src.startsWith('<!--', open)) { const end = src.indexOf('-->', open) + 3; out += src.slice(open, end); i = end; continue }
    const close = src.indexOf('>', open) + 1
    const tag = src.slice(open, close)
    out += tag.split(/('[^']*')/).map((part, k) => k % 2 ? part : part.replace(/"([^"]*)"/g, "'$1'")).join('')
    i = close
    if (/^<script\b/i.test(tag)) { const end = src.indexOf('</script>', i); out += src.slice(i, end); i = end }
  }
  return out
}
const out = singleQuoteAttrs(html)
if (/^\s*<[a-z][^>]*"[^>]*>/im.test(out.replace(/data-composition-variables='[^']*'/, ''))) throw new Error('a double-quoted attribute survived')
mkdirSync(PROJ, { recursive: true })
writeFileSync(path.join(PROJ, 'index.html'), out)
if (args.includes('--link')) {
  const assetsDir = path.join(PROJ, 'assets')
  if (!existsSync(assetsDir)) mkdirSync(assetsDir)
  const imp = path.join(assetsDir, 'imported')
  if (!existsSync(imp)) mkdirSync(imp)
  // one link per managed asset (the project's own imported folder stays the single source), plus local fast-forward clips
  const managedImp = path.join(MANAGED, 'assets', 'imported')
  if (existsSync(managedImp)) for (const f of readdirSync(managedImp)) if (!existsSync(path.join(imp, f))) symlinkSync(path.join(managedImp, f), path.join(imp, f))
  for (const c of sped) {
    const dst = path.join(imp, path.basename(SRC[c.id]))
    if (!existsSync(dst) && existsSync(path.join(LOCAL_CLIPS, c.id + '.mp4'))) copyFileSync(path.join(LOCAL_CLIPS, c.id + '.mp4'), dst)
  }
  const gsap = path.join(assetsDir, 'gsap.min.js')
  if (!existsSync(gsap)) copyFileSync(path.join(MANAGED, 'assets', 'gsap.min.js'), gsap)
  const cfg = path.join(PROJ, 'hyperframes.json')
  if (!existsSync(cfg)) copyFileSync(path.join(MANAGED, 'hyperframes.json'), cfg)
}
console.log(`wrote ${path.join(PROJ, 'index.html')} (${out.length} chars, ${(out.match(/"/g) || []).length} double quotes, ${clips.length} clips, ${cards.length} cards)`)
