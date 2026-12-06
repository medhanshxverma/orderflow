# Current release and maintenance

## Version 0.3

[OrderFlow v0.3.0](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0) is published. Portfolio revision `eedc3db88f` introduced the Orbit edition of the project card. The [current portfolio case study](https://medhanshxverma.github.io/portfolio/projects/orderflow/) describes the simulation. The application and both portfolio routes passed the [production checks](docs/ORBIT_ACCEPTANCE.md#final-production-verification). Follow the [V3 release matrix](docs/ORBIT_ACCEPTANCE.md) and [maintenance runbook](docs/ORBIT.md#reproduce). The public demo is independent of the local broker, PostgreSQL, model server and historical archives. The sections below retain the scope and references of earlier releases.

The working public application is on [GitHub Pages](https://medhanshxverma.github.io/orderflow/). The three editions have implementations and tested workflows. The feature-level scope of each release is set out in [ACCEPTANCE.md](ACCEPTANCE.md). Read [EVIDENCE.md](EVIDENCE.md) before repeating an expensive experiment.

## Version 0.2

Use the [current acceptance matrix](ACCEPTANCE.md#version-02-acceptance) for the eleven v0.2 requests and the [native stream instructions](docs/CONTINUOUS.md) for durable operation. The portfolio stays on its existing repository revision. The interaction-triggered miniature ships through its existing OrderFlow iframe URL. No portfolio rebuild or external brokerage account is needed.

Public application revision `c8d9665413` passed native, PostgreSQL, browser and deployment gates. The public verification exercised OrderFlow and the existing portfolio directly. All 78 files served by the guest site matched the release public tree. The tagged source adds evidence captured after publication. [Deployment](https://github.com/medhanshxverma/orderflow/actions/runs/47443610100) · [Live checks](https://github.com/medhanshxverma/orderflow/actions/runs/47444191570) · [File digests](docs/evidence/v02/deployed-files.json) · [v0.2.0 release and SHA-256 downloads](https://github.com/medhanshxverma/orderflow/releases/tag/v0.2.0)

## Reproduce from a clean checkout

1. Run `make test`, `make sanitize`, `node quant/verify.mjs`, `node institution/tests/desk.mjs`, and `HISTORY_SANITIZE=1 python3 history/test_history.py`.
2. For chronological studies, create the pinned research environment in [quant/README.md](quant/README.md) and run its eight pipeline checks. Keep third-party feed records in a separate private scratch directory.
3. Serve `public/` over HTTP for guest use. To change initial homepage markup, run `npm ci` and `node scripts/render-home.mjs`. For research journal changes, regenerate it with `python3 scripts/journal.py`.
4. Rebuild both wasm binaries with WASI SDK 34 after changing C++. Exercise native/WASM parity before publishing. Use the CMake or Make workflow documented in the README.
5. Follow [the local private runbook](institution/README.md) for accounts, migrations, fake broker, process shards and read-only language-model inference. Stop only the services you started. No service needs to run for the public application.
6. Keep the raw benchmark configurations, source hashes, scopes and seeds with each report. Regenerate the quant provenance register after changing quantitative public assets. Run `python3 scripts/audit.py` against full Git history before pushing a new public release.
7. Browser and pixel checks run remotely on GitHub-hosted Linux. The workflows separate application publication, pre-publication portfolio verification and live-site verification. Capture new evidence only from the actual revision tested.

## External access and open research

Genuine paper brokerage requires an authorized account and matching credentials, supplied only in the private operator environment. Live operations are disabled and untested against a real account. Unreviewed historical records stay local. Full-session ITCH validation needs a suitable independent source. The FI-2010 result is a first-fold exploratory study; additional independently held-out dates and correct instrument boundaries are needed to evaluate transfer. Multi-host consensus, disk/host failure survival, authenticated cloud deployment and human assistive-technology assessment are outside the verified release. The detailed partial rows distinguish scope boundaries from external prerequisites.

## Portfolio publication

The [portfolio card](https://medhanshxverma.github.io/portfolio/) appears immediately before the Playground on the homepage and on the [Projects page](https://medhanshxverma.github.io/portfolio/projects/). The [narrow portfolio commit](https://github.com/medhanshxverma/portfolio/commit/aa51329ca1ee1943ba056a64fca6f385837913d5) reuses the guest WASM miniature in its own session. The live-site check executed a 12-share buy through that iframe. [Screenshot](docs/media/portfolio-card.png) · [Pre-publication checks](https://github.com/medhanshxverma/orderflow/actions/runs/47438026438) · [Live check](https://github.com/medhanshxverma/orderflow/actions/runs/47439557450)

## Version 0.1 archive

The [v0.1.0 release](https://github.com/medhanshxverma/orderflow/releases/tag/v0.1.0) includes the source, the self-contained guest site and SHA-256 checksums. The documentation checkpoint follows deployed application revision `d17b13a`. The [final deployment workflow](https://github.com/medhanshxverma/orderflow/actions/runs/47438960362) passed native, sanitizer, private PostgreSQL and browser tests before publishing. All 73 files served by Pages matched the Git public tree byte for byte. [Published asset digests and portfolio link checks](docs/evidence/deployed-bytes.json)

A fresh export of the application revision passed the native and WASM tests, historical parser checks under sanitizers, quantitative checks, trading desk checks and 1,536 liquidity sweeps. It reproduced the FIFO snapshot digest, liquidity evidence, static homepage and journal. [Reproduction commands](README.md) · [Durable portfolio patch](portfolio/orderflow-card.patch)

During v0.2 publication, the first Pages deployment attempt could not find its newly uploaded artifact. The native, private and browser jobs had already passed. A retry of only the failed deployment job published the same source revision. The subsequent live checks and file digests identify the deployed content. [Publication run and attempts](https://github.com/medhanshxverma/orderflow/actions/runs/47443610100)
