#!/bin/bash
# Run the pinned CLI's full check on the project and print a compact findings summary.
WORK=${FMD_WORK:-/tmp/fmd-promo-work}
PROJ=${1:-$WORK/proj}
RT=${OPENMOTION_HOME:-$HOME/.local/share/open-motion}
cd "$PROJ" || exit 1
node $RT/node_modules/hyperframes/bin/hyperframes.mjs check . --json > $WORK/check.json 2>$WORK/check.err
echo "exit=$?"
FMD_WORK_CHECK=$WORK/check.json python3 - <<'PY'
import json, os
raw=open(os.environ['FMD_WORK_CHECK']).read()
try: d=json.loads(raw[raw.index('{'):])
except Exception as e:
    print('RAW', raw[:1500]); raise SystemExit
print('ok',d['ok'],'| lint',d['lint']['errorCount'],d['lint']['warningCount'],'| runtime',d['runtime']['errorCount'],d['runtime']['warningCount'],'| layout',d['layout']['errorCount'],d['layout']['warningCount'],'| contrast',d['contrast']['errorCount'],d['contrast']['warningCount'],'| craft',d['craft']['errorCount'],d['craft']['warningCount'],'| audio',d['audio']['errorCount'],d['audio']['warningCount'],d['audio']['infoCount'])
for sec in ('lint','runtime','layout','contrast','craft','audio'):
    for f in d[sec]['findings']:
        print(f"  [{sec}/{f.get('severity')}] {f.get('code')} @{f.get('time')} {f.get('selector','')[:50]} :: {f.get('message','')[:260]}")
PY
grep -v "check: \(samples\|craft\) " $WORK/check.err | grep -v "^\[INFO\]" | tail -5
