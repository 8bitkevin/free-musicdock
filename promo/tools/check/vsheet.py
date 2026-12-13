#!/usr/bin/env python3
"""vsheet.py <video> <t0> <t1> <step> <cols> <out.jpg> [tile_width]
Tile frames of a rendered video between t0..t1 (seconds) into one contact sheet, row by row from the top left.
The time of every tile is printed to stdout in the same order (this ffmpeg build has no drawtext)."""
import subprocess, sys, os, tempfile
video, t0, t1, step, cols, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
tw = int(sys.argv[7]) if len(sys.argv) > 7 else 470
fps = 30
f0, f1 = int(round(t0 * fps)), int(round(t1 * fps))
st = max(1, int(round(step * fps)))
frames = list(range(f0, f1 + 1, st))
tmp = tempfile.mkdtemp(prefix='vsheet_')
for i, f in enumerate(frames):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', video, '-vf', f"select='eq(n\\,{f})',scale={tw}:-2", '-fps_mode', 'passthrough', '-frames:v', '1', '-update', '1', f'{tmp}/{i:03d}.png'], check=True)
rows = (len(frames) + cols - 1) // cols
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '1', '-i', f'{tmp}/%03d.png', '-vf', f'tile={cols}x{rows}:padding=3:color=0x202020', '-frames:v', '1', '-update', '1', '-q:v', '3', out], check=True)
subprocess.run(['rm', '-rf', tmp])
print('tiles', len(frames), '->', out); print('times:', ' '.join(f'{f/fps:.3f}' for f in frames))
