#!/usr/bin/env python3
"""seams.py <video> [threshold]
List frames whose difference from the previous frame stands out from its neighbourhood (candidate seams/glitches)."""
import subprocess, sys, struct
video = sys.argv[1]; thr = float(sys.argv[2]) if len(sys.argv) > 2 else 3.0
W, H = 192, 108
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', video, '-vf', f'scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True).stdout
n = len(raw) // (W * H)
diffs = [0.0]
for i in range(1, n):
    a, b = raw[(i - 1) * W * H:i * W * H], raw[i * W * H:(i + 1) * W * H]
    diffs.append(sum(abs(x - y) for x, y in zip(a[::3], b[::3])) / (len(a[::3])))
# local baseline: median of the 6 neighbours (3 before skipping the previous frame, 3 after)
def med(v): 
    v = sorted(v); return v[len(v) // 2]
out = []
for i in range(1, n):
    nb = [diffs[j] for j in range(max(1, i - 4), min(n, i + 5)) if abs(j - i) > 1]
    base = med(nb) if nb else 0
    r = diffs[i] / base if base > 0.35 else (99 if diffs[i] > 0.35 else 0)
    if diffs[i] > 0.9 and r >= thr: out.append((i, round(i / 30, 3), round(diffs[i], 2), round(base, 2), round(r, 1)))
print('frames', n, 'candidate seams:', len(out))
for o in out: print('  frame %4d  t=%7.3f  diff=%5.2f  local=%5.2f  ratio=%5.1f' % o)
