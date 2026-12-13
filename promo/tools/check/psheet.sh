#!/bin/bash
# psheet.sh <out.jpg> <tileWidth> <cols> <png...>  -> contact sheet from existing PNG frames (labelled by order)
OUT=$1; W=$2; C=$3; shift 3
N=$#; ROWS=$(( (N + C - 1) / C ))
L=$(mktemp); for f in "$@"; do echo "file '$(cd "$(dirname "$f")" && pwd)/$(basename "$f")'" >> "$L"; done
ffmpeg -v error -y -f concat -safe 0 -i "$L" -vf "scale=$W:-2,tile=${C}x${ROWS}:padding=4:color=white" -frames:v 1 -update 1 -q:v 3 "$OUT"; rm -f "$L"
echo "$OUT: $N tiles ($C x $ROWS)"
