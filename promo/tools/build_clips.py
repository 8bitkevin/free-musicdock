#!/usr/bin/env python3
"""Build CFR 60fps H.264 clips from recorded JPEG frame sequences (timestamps per frame)."""
import json, os, statistics, subprocess, sys
WORK = os.environ.get('FMD_WORK', '/tmp/fmd-promo-work')  # scratch folder shared by the pipeline
REC = os.path.join(WORK, 'rec')
OUT = os.path.join(WORK, 'clips')
os.makedirs(OUT, exist_ok=True)
names = sys.argv[1:] or ['search', 'browse', 'dock', 'detail2', 'eq', 'themes']  # the scenes the film cuts from
for name in names:
    d = os.path.join(REC, name)
    m = json.load(open(os.path.join(d, 'meta.json')))
    fr = m['frames']
    if len(fr) < 2: print('skip', name); continue
    dts = [fr[i + 1][0] - fr[i][0] for i in range(len(fr) - 1)]
    last = statistics.median(dts)
    lst = os.path.join(OUT, name + '.txt')
    with open(lst, 'w') as fh:
        for i, (t, f) in enumerate(fr):
            fh.write(f"file '{os.path.join(d, 'frames', f)}'\nduration {max(1/240, (dts[i] if i < len(dts) else last)):.6f}\n")
        fh.write(f"file '{os.path.join(d, 'frames', fr[-1][1])}'\n")
    out = os.path.join(OUT, name + '.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst,
                    '-vf', 'fps=60', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-g', '30',
                    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], check=True)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout)
    print(f'{name}: frames={len(fr)} src={fr[-1][0]:.2f}s out={dur:.2f}s size={os.path.getsize(out)/1048576:.1f}MB fps~{len(fr)/fr[-1][0]:.1f}')
