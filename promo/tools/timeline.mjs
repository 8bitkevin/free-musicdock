// Shared beat map for the Free MusicDock promo: one source of truth for picture (build.mjs)
// and sound (music.mjs). 120 BPM, 30 fps -> one beat = 15 frames. All times are frames.
export const FPS = 30
export const BEAT = 15
export const HOOK_FRAMES = 90 // opening cards 5 / 1 / 0 sit on 0.0 / 1.0 / 2.0 s; the app enters at 3.0 s
export const TOTAL_FRAMES = 1290 // 43.0 s

const A = 'assets/imported/'
export const SRC = {
  search: A + 'ec1d2de4-9840-4394-adaa-1f57d600347a.mp4',
  browse: A + '6c8ef6d0-2107-4d82-a081-a03ce1752a05.mp4',
  dock: A + '616a8f5c-2cb4-4e27-ad5a-d94b4da4be5a.mp4',
  detail: A + '3587196f-5943-45e8-b4dc-d06ac7511d1a.mp4',
  eq: A + 'c4362aca-4aa7-4489-8528-e81d4613bafe.mp4',
  themes: A + '517cfa90-f377-4015-a5b6-147d999d744b.mp4',
  // fast-forward clips pre-built from the footage above (node speedups.mjs)
  sweep: A + 'c9d3f1cc-08e9-4824-a381-848401e9d358.mp4',
  glide: A + '7bc7d6f2-b382-4afb-83e3-30bed1ae19a8.mp4',
  scroll: A + '0fd43f1e-15b6-452f-89e9-18346bc958b4.mp4',
  flick: A + '0fd20ce7-62aa-4b47-9cda-4a2c78698edc.mp4',
}

// Footage source-tab clicks (seconds into the search clip).
const TAB_CLICKS = [7.962, 13.124, 18.257, 23.458, 28.553, 33.591]

// Footage played faster than real time, read from the local recording clips/<from>.mp4.
// [start seconds, source seconds] per segment; built at 60 fps.
// Film frame k of such a clip shows source time tau + k / 30 * rate.
export const sped = [
  { id: 'sweep', from: 'search', rate: 2.5, segs: TAB_CLICKS.map(tc => [tc - 0.30, 1.25]) }, // six source hops, 0.5 s each
  { id: 'glide', from: 'browse', rate: 4, tau: 3.80, dur: 2.40 }, // the pointer darts from the nav onto the grid
  { id: 'scroll', from: 'browse', rate: 3, tau: 6.20, dur: 2.70 }, // the page scrolls down one row
  { id: 'flick', from: 'browse', rate: 7.84, tau: 18.44, dur: 2.50 }, // and settles back at the top
]

// start / duration in frames, mediaStart in source seconds.
export const clips = [
  // search: type 小美满
  { id: 's-type', src: SRC.search, start: 90, duration: 52, mediaStart: 2.297 },
  { id: 's-load', src: SRC.search, start: 142, duration: 19, mediaStart: 4.862 }, // rows land on the beat at 5.0 s
  { id: 's-sweep', src: SRC.sweep, start: 161, duration: 90, mediaStart: 0 },
  { id: 's-agg', src: SRC.search, start: 251, duration: 25, mediaStart: TAB_CLICKS[5] - 0.3 + 1.25 },
  // browse: nav click -> covers load -> pointer onto the grid -> scroll one row -> back to top -> playlist card
  { id: 'b-list', src: SRC.browse, start: 276, duration: 33, mediaStart: 1.30 },
  { id: 'b-glide', src: SRC.glide, start: 309, duration: 18, mediaStart: 0 },
  { id: 'b-scroll', src: SRC.scroll, start: 327, duration: 27, mediaStart: 0 },
  { id: 'b-flick', src: SRC.flick, start: 354, duration: 10, mediaStart: 0 },
  { id: 'b-card', src: SRC.browse, start: 364, duration: 8, mediaStart: 22.80 }, // hover + press
  { id: 'b-detail', src: SRC.browse, start: 372, duration: 36, mediaStart: 23.66 }, // cut on the click, skipping the loading state
  { id: 'b-board', src: SRC.browse, start: 408, duration: 30, mediaStart: 34.2 },
  // dock: double-click plays
  { id: 'd-play', src: SRC.dock, start: 438, duration: 99, mediaStart: 1.715 },
  // play detail: cover click, slide-in, lyrics
  { id: 'e-lyric', src: SRC.detail, start: 537, duration: 207, mediaStart: 1.51 },
  // equalizer: open, four presets, settle
  { id: 'q-open', src: SRC.eq, start: 744, duration: 32, mediaStart: 1.7 },
  { id: 'q-p1', src: SRC.eq, start: 776, duration: 15, mediaStart: 4.5077 },
  { id: 'q-p2', src: SRC.eq, start: 791, duration: 15, mediaStart: 6.4067 },
  { id: 'q-p3', src: SRC.eq, start: 806, duration: 15, mediaStart: 8.2917 },
  { id: 'q-p4', src: SRC.eq, start: 821, duration: 15, mediaStart: 10.1847 },
  { id: 'q-set', src: SRC.eq, start: 836, duration: 13, mediaStart: 10.6847 },
  // themes: settings nav, 更多主题 (the 15 swatches pop in one by one), five theme clicks on consecutive bars
  { id: 'h-nav', src: SRC.themes, start: 849, duration: 42, mediaStart: 0.846 },
  { id: 'h-more', src: SRC.themes, start: 891, duration: 34, mediaStart: 4.125 },
  { id: 'h-t1', src: SRC.themes, start: 925, duration: 20, mediaStart: 6.371 },
  { id: 'h-t2', src: SRC.themes, start: 945, duration: 30, mediaStart: 7.788 },
  { id: 'h-t3', src: SRC.themes, start: 975, duration: 30, mediaStart: 9.584 },
  { id: 'h-t4', src: SRC.themes, start: 1005, duration: 30, mediaStart: 11.28 },
  { id: 'h-t5', src: SRC.themes, start: 1035, duration: 50, mediaStart: 13.473 }, // runs under the zoom-through
]

// Cursor clicks in app CSS pixels (1202x776), frame + kind. These drive the pointer and the click sounds.
export const clicks = [
  { f: 96, x: 633, y: 38, kind: 'click' }, // focus search box
  ...TAB_CLICKS.map((tc, k) => ({ f: 165 + 15 * k, x: [160, 236, 309, 389, 471, 547][k], y: 94, kind: 'click' })),
  { f: 280, x: 52, y: 223, kind: 'click' }, // nav: song lists
  { f: 372, x: 216, y: 270, kind: 'click' }, // playlist card
  { f: 450, x: 650, y: 188, kind: 'dblclick' }, // double-click row: play
  { f: 546, x: 162, y: 722, kind: 'click' }, // dock cover: play detail
  { f: 750, x: 843, y: 695, kind: 'click' }, // EQ button
  { f: 780, x: 686, y: 407, kind: 'click' }, // preset 舞曲
  { f: 795, x: 736, y: 407, kind: 'click' }, // preset 摇滚
  { f: 810, x: 836, y: 407, kind: 'click' }, // preset 人声
  { f: 825, x: 786, y: 407, kind: 'click' }, // preset 古典
  { f: 870, x: 52, y: 729, kind: 'click' }, // nav: settings
  { f: 900, x: 507, y: 427, kind: 'click' }, // 更多主题
  { f: 930, x: 520, y: 427, kind: 'click' }, // theme 蓝田生玉
  { f: 960, x: 708, y: 427, kind: 'click' }, // theme 橙黄橘绿
  { f: 990, x: 990, y: 427, kind: 'click' }, // theme 重斤球紫
  { f: 1020, x: 802, y: 427, kind: 'click' }, // theme 热情似火
  { f: 1050, x: 426, y: 427, kind: 'click' }, // theme 绿意盎然
]

// The recorded pointer's position at each film frame of the glide (sampled from the browse recording's cursor log),
// so the overlay pointer rides the same path as the hover highlights that are baked into the footage.
export const pointerPath = [
  [309, 56, 224], [310, 73, 230], [311, 103, 241], [312, 128, 249], [313, 167, 263], [314, 198, 274], [315, 252, 292],
  [316, 338, 322], [317, 409, 347], [318, 491, 376], [319, 559, 400], [320, 626, 422], [321, 674, 440], [322, 710, 452],
  [323, 733, 460], [324, 757, 468], [325, 772, 474], [326, 787, 479], [327, 790, 480],
]

// Picture cues for sound design (frames).
export const cues = {
  hookHits: [0, 30, 60], // 5 / 1 / 0
  keystrokes: [105, 113, 121], // 小 / 美 / 满
  enter: 139,
  resultsLand: 150,
  lyricLines: [604, 630, 729], // active lyric line changes
  whooshes: [90, 276, 552, 849, 1077], // app whip-in, page whip, slide-in, zoom-out, cover-wall burst
  scrolls: [327, 354], // song-list page scrolls down, flicks back to the top
  wallCollapse: 1140,
  iconLand: 1170, // 39.0 s impact
}

// Theme accents (app theme colours) at their click frames, for the stage glow.
export const themeColors = [
  { f: 930, hex: '#3A8FD0' },
  { f: 960, hex: '#E0A23C' },
  { f: 990, hex: '#8A55B2' },
  { f: 1020, hex: '#C94B45' },
  { f: 1050, hex: '#4DAF7C' },
]

export const captions = [
  { id: 'cap-sources', varId: 'capSources', text: '五大音源', start: 150, duration: 123 },
  { id: 'cap-browse', varId: 'capBrowse', text: '歌单 · 排行榜', start: 285, duration: 147 },
  { id: 'cap-play', varId: 'capPlay', text: '一点就播', start: 453, duration: 81 },
  { id: 'cap-lyric', varId: 'capLyric', text: '歌词同步', start: 576, duration: 156, pos: 'left' },
  { id: 'cap-eq', varId: 'capEq', text: '均衡器 · 混响', start: 762, duration: 84 },
  { id: 'cap-theme', varId: 'capTheme', text: '15 款主题', start: 912, duration: 150 },
]
