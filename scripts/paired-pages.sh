#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/v1/orderflow build/v2/orderflow
git archive v0.1.0:public | tar -x -C build/v1/orderflow
cp -R public/. build/v2/orderflow/
git clone -q https://github.com/medhanshxverma/portfolio.git build/portfolio-compare
git -C build/portfolio-compare checkout --quiet aa51329ca1ee1943ba056a64fca6f385837913d5
(cd build/portfolio-compare && npm ci && NEXT_PUBLIC_BASE_PATH=/portfolio NEXT_PUBLIC_SITE_URL=https://medhanshxverma.github.io/portfolio NEXT_TELEMETRY_DISABLED=1 npm run build)
for edition in v1 v2; do
  cp -R build/portfolio-compare/out "build/$edition/portfolio"
done
python3 - <<'PY'
from pathlib import Path
for version, port in [('v1',8101),('v2',8102)]:
    for file in Path('build',version,'portfolio').rglob('*'):
        if file.suffix in {'.html','.js','.txt','.json'}:
            file.write_bytes(file.read_bytes().replace(b'https://medhanshxverma.github.io/orderflow/', f'http://127.0.0.1:{port}/orderflow/'.encode()))
PY
python3 -m http.server 8101 --bind 127.0.0.1 -d build/v1 >/tmp/v1-qa.log 2>&1 &
left=$!
python3 -m http.server 8102 --bind 127.0.0.1 -d build/v2 >/tmp/v2-qa.log 2>&1 &
right=$!
trap 'kill "$left" "$right" 2>/dev/null || true' EXIT
node tests/paired-pages.mjs
