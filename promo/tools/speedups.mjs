// Builds the fast-forward clips with ffmpeg from the recorded source clips, so the composition only ever plays 1x video
// (a clip that is re-timed at render time tore its first frame). Output: 60 fps, exactly frames = round(dur / rate * 60).
// usage: node speedups.mjs [clipsDir] [outDir]   (defaults under $FMD_WORK, /tmp/fmd-promo-work)
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { sped } from './timeline.mjs'

const WORK = process.env.FMD_WORK || '/tmp/fmd-promo-work'
const CLIPS = process.argv[2] || WORK + '/clips'
const OUT = process.argv[3] || CLIPS
const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-g', '30',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an']

for (const c of sped) {
  const src = path.join(CLIPS, c.from + '.mp4')
  const segs = c.segs || [[c.tau, c.dur]]
  const inputs = segs.flatMap(([t0, dur]) => ['-ss', t0, '-t', dur + 0.05, '-i', src])
  const chains = segs.map(([, dur], i) => {
    const n = Math.round(dur / c.rate * 60)
    return `[${i}:v]setpts=PTS/${c.rate},fps=60,trim=end_frame=${n},setpts=PTS-STARTPTS[s${i}]`
  })
  const total = segs.reduce((s, [, dur]) => s + Math.round(dur / c.rate * 60), 0)
  const join = segs.map((_, i) => `[s${i}]`).join('')
  const vf = segs.length > 1 ? `${join}concat=n=${segs.length}:v=1:a=0` : `${join}null`
  const out = path.join(OUT, `${c.id}.mp4`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${chains.join(';')};${vf},format=yuv420p[v]`,
    '-map', '[v]', '-frames:v', String(total), ...enc, out])
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=nb_frames,r_frame_rate,width,height:format=duration', '-of', 'json', out], { encoding: 'utf8' }))
  const st = probe.streams[0]
  console.log(`${c.id}: ${st.nb_frames} frames (${total} expected), ${st.r_frame_rate} fps, ${st.width}x${st.height}, ${probe.format.duration}s, x${c.rate}`)
  if (+st.nb_frames !== total) throw new Error(`${c.id}: expected ${total} frames, got ${st.nb_frames}`)
}
