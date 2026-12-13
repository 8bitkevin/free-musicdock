#!/usr/bin/env python3
"""sheet.py <clip> <t0> <t1> <step> <cols> <out.jpg> [crop w:h:x:y] [scale width]
Tile frames of a recorded clip between t0..t1 (clip seconds) into one contact sheet."""
import json, os, subprocess, sys
clip, t0, t1, step, cols, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
crop = sys.argv[7] if len(sys.argv) > 7 and ':' in sys.argv[7] else None
scale_w = int(sys.argv[8]) if len(sys.argv) > 8 else 420
m = json.load(open(os.path.join(clip, 'meta.json')))
frames = m['frames']
sel, nxt = [], t0
for t, f in frames:
    if t >= nxt - 1e-6:
        sel.append((t, f)); nxt += step
    if t > t1: break
lst = out + '.txt'
with open(lst, 'w') as fh:
    for t, f in sel: fh.write(f"file '{os.path.join(clip, 'frames', f)}'\nduration 0.04\n")
rows = (len(sel) + cols - 1) // cols
vf = (f'crop={crop},' if crop else '') + f'scale={scale_w}:-2'
cmd = ['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', vf + f',tile={cols}x{rows}:padding=4:color=white', '-frames:v', '1', '-q:v', '3', out]
subprocess.run(cmd, check=True)
print('tiles', len(sel), [round(t, 2) for t, _ in sel])
