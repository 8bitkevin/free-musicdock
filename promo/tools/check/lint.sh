#!/bin/bash
# Lint the local project with the pinned CLI and with the Studio policy linter; print a compact summary.
PROJ=${1:-${FMD_WORK:-/tmp/fmd-promo-work}/proj}
RT=${OPENMOTION_HOME:-$HOME/.local/share/open-motion}
HF=$RT/node_modules/hyperframes/bin/hyperframes.mjs
cd "$PROJ" || exit 1
echo "=== cli lint ==="
node $HF lint . 2>&1 | grep -E "error\(s\)|✖|✗|Error" | head -5
echo "=== studio lint ==="
node $RT/scripts/lint-project.mjs $RT "$PROJ" 2>&1 | python3 -c "
import json,sys,collections
raw=sys.stdin.read().strip().splitlines()
try:
    d=json.loads(raw[-1])
except Exception as e:
    print('RAW:', ' '.join(raw)[:2000]); sys.exit(0)
print('ok',d['ok'],'errors',d['errorCount'],'warnings',d['warningCount'],'infos',d['infoCount'])
seen=collections.OrderedDict()
for f in d['findings']:
    key=(f.get('severity'), f.get('rule') or (f.get('message') or '')[:40])
    if key not in seen: seen[key]=[0, f.get('message',''), str(f.get('line',''))]
    seen[key][0]+=1
for (sev,rule),(n,msg,line) in seen.items():
    print(f'  [{sev}] x{n} {rule} | line {line} | {msg[:170]}')
"
