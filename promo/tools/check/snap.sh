#!/bin/bash
# Usage: snap.sh <outSubdir> <comma-separated-seconds>  -> PNG frames + contact sheets under /tmp/fmd-promo-work/<outSubdir>
WORK=${FMD_WORK:-/tmp/fmd-promo-work}
OUT=$WORK/$1
RT=${OPENMOTION_HOME:-$HOME/.local/share/open-motion}
rm -rf "$OUT"
cd $WORK/proj || exit 1
node $RT/node_modules/hyperframes/bin/hyperframes.mjs snapshot . --at "$2" --no-end -o "$OUT" --json > "$OUT.json" 2> "$OUT.err"
echo "exit=$? frames=$(ls "$OUT" | grep -c 'frame-') sheets=$(ls "$OUT" | grep -c 'contact-sheet')"
grep -v "^\[INFO\]" "$OUT.err" | tail -3
