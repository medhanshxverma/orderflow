#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/previous/orderflow build/orbit/orderflow
git archive v0.2.0:public | tar -x -C build/previous/orderflow
cp -R public/. build/orbit/orderflow/
git clone -q https://github.com/medhanshxverma/portfolio.git build/portfolio-compare
git -C build/portfolio-compare checkout --quiet aa51329ca1ee1943ba056a64fca6f385837913d5
(cd build/portfolio-compare && npm ci && NEXT_PUBLIC_BASE_PATH=/portfolio NEXT_PUBLIC_SITE_URL=https://medhanshxverma.github.io/portfolio NEXT_TELEMETRY_DISABLED=1 npm run build)
cp -R build/portfolio-compare/out build/previous/portfolio
git -C build/portfolio-compare apply "$PWD/portfolio/orderflow-card.patch"
(cd build/portfolio-compare && NEXT_PUBLIC_BASE_PATH=/portfolio NEXT_PUBLIC_SITE_URL=https://medhanshxverma.github.io/portfolio NEXT_TELEMETRY_DISABLED=1 npm run build)
cp -R build/portfolio-compare/out build/orbit/portfolio
python3 - <<'PY'
from pathlib import Path
for version, port in [('previous',8101),('orbit',8102)]:
    for file in Path('build',version,'portfolio').rglob('*'):
        if file.suffix in {'.html','.js','.txt','.json'}:
            file.write_bytes(file.read_bytes().replace(b'https://medhanshxverma.github.io/orderflow/', f'http://127.0.0.1:{port}/orderflow/'.encode()))
PY
python3 -m http.server 8101 --bind 127.0.0.1 -d build/previous >/tmp/previous-qa.log 2>&1 &
left=$!
python3 -m http.server 8102 --bind 127.0.0.1 -d build/orbit >/tmp/orbit-qa.log 2>&1 &
right=$!
trap 'kill "$left" "$right" 2>/dev/null || true' EXIT
node tests/paired-pages.mjs
