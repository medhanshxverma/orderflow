# OrderFlow v0.3.0 acceptance matrix

Verified means a recorded, scoped test or experiment exercised the implementation. Implemented marks a delivered artifact or control without an independent acceptance measurement at that exact level. Partial and blocked identify the boundary and its cause. The final production verification follows the immutable v0.3.0 application release.

| # | Requested deliverable | Status | Evidence and scope |
|---:|---|---|---|
| 1 | Complete Orbit redesign | Verified | New home, typography, figure-first workspace and navigation. [Evidence](ORBIT.md) |
| 2 | Authentic Sora, Manrope, and JetBrains Mono typography | Verified | Three self-hosted Latin variable faces, original OFL notices, rendered Sora check. [Evidence](../public/licenses/sora-OFL.txt) |
| 3 | Original Orbit branding | Verified | Original orbital mark, variants, wordmark, favicon and social image. [Evidence](../public/assets/mark.svg) |
| 4 | Midnight theme | Verified | Persistent Midnight, Daylight and optional system preference, tested across six widths. [Evidence](../tests/browser.mjs) |
| 5 | Daylight theme | Verified | Persistent Midnight, Daylight and optional system preference, tested across six widths. [Evidence](../tests/browser.mjs) |
| 6 | Exhibition mode | Verified | Exhibition hides navigation and panels, preserves the timeline and has a visible exit. [Evidence](../tests/orbit-browser.mjs) |
| 7 | Redesigned homepage | Verified | HTML contains a genuine paused seed-41 opening with no idle WASM download. [Evidence](../scripts/render-home.mjs) |
| 8 | Connected workspace | Verified | Persistent presets choose Theatre, the human ticket, or controlled research. Shared selection, timeline and inspector; panel width and visibility are stored locally. [Evidence](../public/orbit/workspace.mjs) |
| 9 | Explorer layout | Verified | Persistent presets choose Theatre, the human ticket, or controlled research. Shared selection, timeline and inspector; panel width and visibility are stored locally. [Evidence](../public/orbit/workspace.mjs) |
| 10 | Trader layout | Verified | Persistent presets choose Theatre, the human ticket, or controlled research. Shared selection, timeline and inspector; panel width and visibility are stored locally. [Evidence](../public/orbit/workspace.mjs) |
| 11 | Researcher layout | Verified | Persistent presets choose Theatre, the human ticket, or controlled research. Shared selection, timeline and inspector; panel width and visibility are stored locally. [Evidence](../public/orbit/workspace.mjs) |
| 12 | Deterministic simulation kernel | Verified | Independent random streams, delayed information, stable heap ordering, integer reservations and fees. Eleven kernel groups exercised the financial path. [Evidence](../orbit/kernel-verification.json) |
| 13 | Autonomous simulated participants | Verified | Independent random streams, delayed information, stable heap ordering, integer reservations and fees. Eleven kernel groups exercised the financial path. [Evidence](../orbit/kernel-verification.json) |
| 14 | Simulated communication latency | Verified | Independent random streams, delayed information, stable heap ordering, integer reservations and fees. Eleven kernel groups exercised the financial path. [Evidence](../orbit/kernel-verification.json) |
| 15 | Participant accounting | Verified | Independent random streams, delayed information, stable heap ordering, integer reservations and fees. Eleven kernel groups exercised the financial path. [Evidence](../orbit/kernel-verification.json) |
| 16 | Participant-aware matching | Verified | Gateway preflight blocks self-crosses including hidden reserves. Three C++ matchers keep FIFO queues. [Evidence](../orbit/verify-kernel.mjs) |
| 17 | Market Theatre | Verified | Pause, playback rate, step, recorded rewind, pan, focus and linked inspection. Marked messages reference actual events. [Evidence](../tests/orbit-browser.mjs) |
| 18 | Context Inspector | Partial | Participant, venue, order and event inspector are shared. Packets and timing traces use recording-scoped inspectors. No universal inspector for arbitrary outside instruments. [Evidence](../public/orbit/analysis.mjs) |
| 19 | Semantic zoom | Implemented | Five focus levels, selected actor filtering, and participant following use the current event window. Tables and selectors support keyboard inspection. [Evidence](../public/orbit/workspace.mjs) |
| 20 | Follow mode | Implemented | Five focus levels, selected actor filtering, and participant following use the current event window. Tables and selectors support keyboard inspection. [Evidence](../public/orbit/workspace.mjs) |
| 21 | Causal Lens | Verified | Recorded incoming and resting dependencies, parent/child traversal, correlation and event lookup. [Evidence](../orbit/ANATOMY_OF_AN_EVENT.md) |
| 22 | Market Pulse | Verified | 20 ms windows, sample statistics, contributing events, chart and count table. Missing two-sided observations are excluded from return dispersion. [Evidence](../public/orbit/analysis.mjs) |
| 23 | Liquidity Sculpture | Verified | Published venue, price and time samples; projection rotation, zoom, heatmap, time slice and exact levels. [Evidence](../public/orbit/analysis.mjs) |
| 24 | Capital Constellation | Verified | Current inventory shares, cash, reservations, fees and bilateral trades from the same ledger, with numerical table. [Evidence](../public/orbit/analysis.mjs) |
| 25 | Scenario Library | Verified | Eight bounded scenarios cover pre-open, opening, continuous execution, interruption, reopening, closing and closed. The small auction oracle checked 12,960 allocations. [Evidence](../orbit/auction-audit.json) |
| 26 | Opening auction | Verified | Eight bounded scenarios cover pre-open, opening, continuous execution, interruption, reopening, closing and closed. The small auction oracle checked 12,960 allocations. [Evidence](../orbit/auction-audit.json) |
| 27 | Closing auction | Verified | Eight bounded scenarios cover pre-open, opening, continuous execution, interruption, reopening, closing and closed. The small auction oracle checked 12,960 allocations. [Evidence](../orbit/auction-audit.json) |
| 28 | Trading session model | Verified | Eight bounded scenarios cover pre-open, opening, continuous execution, interruption, reopening, closing and closed. The small auction oracle checked 12,960 allocations. [Evidence](../orbit/auction-audit.json) |
| 29 | Simulated market interruption | Verified | Eight bounded scenarios cover pre-open, opening, continuous execution, interruption, reopening, closing and closed. The small auction oracle checked 12,960 allocations. [Evidence](../orbit/auction-audit.json) |
| 30 | Time Machine | Verified | Full state, pending tasks, manual inputs, identity watermarks and random streams round-trip. Native-fed and WASM logical states have the same SHA-256 for the recorded reference run. [Evidence](../orbit/verify-rewind.mjs) |
| 31 | Full simulation checkpoints | Verified | Full state, pending tasks, manual inputs, identity watermarks and random streams round-trip. Native-fed and WASM logical states have the same SHA-256 for the recorded reference run. [Evidence](../orbit/verify-rewind.mjs) |
| 32 | State hashing | Verified | Full state, pending tasks, manual inputs, identity watermarks and random streams round-trip. Native-fed and WASM logical states have the same SHA-256 for the recorded reference run. [Evidence](../orbit/verify-rewind.mjs) |
| 33 | Parallel Universe Lab | Verified | Shared starting state, isolated branches, controlled interventions, paired seeds and editable 3 × 3 sweeps. [Evidence](../orbit/research/PARALLEL.md) |
| 34 | Controlled A/B experiments | Verified | Shared starting state, isolated branches, controlled interventions, paired seeds and editable 3 × 3 sweeps. [Evidence](../orbit/research/PARALLEL.md) |
| 35 | Experiment Matrix | Verified | Shared starting state, isolated branches, controlled interventions, paired seeds and editable 3 × 3 sweeps. [Evidence](../orbit/research/PARALLEL.md) |
| 36 | Market Atlas | Verified | Three venues and fee, nominal-price, depth, latency and split-routing policies. Mark and fees are recorded separately. [Evidence](../orbit/FRAGMENTED_MARKET.md) |
| 37 | Simulated multi-venue routing | Verified | Three venues and fee, nominal-price, depth, latency and split-routing policies. Mark and fees are recorded separately. [Evidence](../orbit/FRAGMENTED_MARKET.md) |
| 38 | Execution Arena | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 39 | Immediate execution policy | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 40 | TWAP | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 41 | VWAP scheduling | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 42 | POV execution | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 43 | Adaptive execution | Verified | Five distinct execution policies. Two provision conditions and eight common seeds give 80 policy runs with explicit residual, arrival, fee and shortfall treatment. [Evidence](../orbit/research/EXECUTION.md) |
| 44 | Strategy Workbench | Verified | A typed graph validates node shape, connectivity, bounds and delivered information before isolated execution. [Evidence](../public/orbit/research-graph.mjs) |
| 45 | FIX gateway | Verified | Subset implementations with framing fixtures, field offsets, real native fills and a synthetic feed reconstruction check. Venue certification is outside scope. [Evidence](../protocols/README.md) |
| 46 | OUCH subset | Verified | Subset implementations with framing fixtures, field offsets, real native fills and a synthetic feed reconstruction check. Venue certification is outside scope. [Evidence](../protocols/README.md) |
| 47 | Synthetic ITCH publisher | Verified | Subset implementations with framing fixtures, field offsets, real native fills and a synthetic feed reconstruction check. Venue certification is outside scope. [Evidence](../protocols/README.md) |
| 48 | TCP network experiments | Verified | Loopback sessions, ordinary split reads, backpressure, duplicate/reordered packets, gap detection and snapshot recovery. [Evidence](../protocols/test_protocols.py) |
| 49 | UDP gap recovery | Verified | Loopback sessions, ordinary split reads, backpressure, duplicate/reordered packets, gap detection and snapshot recovery. [Evidence](../protocols/test_protocols.py) |
| 50 | Packet Inspector | Verified | 44 capture examples, exact byte highlighting, order dependencies inside a recorded connection and validated field spans. [Evidence](../protocols/test_view.mjs) |
| 51 | Latency Observatory | Verified | 500 measured order round trips and stage timings; five-trial profiles and bounded renderer/kernel measurements. These workloads have different timing boundaries. [Evidence](../protocols/ACKNOWLEDGMENT.md) |
| 52 | Actual profiling evidence | Verified | 500 measured order round trips and stage timings; five-trial profiles and bounded renderer/kernel measurements. These workloads have different timing boundaries. [Evidence](../protocols/ACKNOWLEDGMENT.md) |
| 53 | End-to-end benchmarks | Verified | 500 measured order round trips and stage timings; five-trial profiles and bounded renderer/kernel measurements. These workloads have different timing boundaries. [Evidence](../protocols/ACKNOWLEDGMENT.md) |
| 54 | Journal compaction | Verified | Atomic publication of bounded full-state checkpoints plus incremental suffix. Eight interrupted phases and six damaged/missing cases. [Evidence](../protocols/CHECKPOINTS.md) |
| 55 | Stronger recovery tests | Verified | Atomic publication of bounded full-state checkpoints plus incremental suffix. Eight interrupted phases and six damaged/missing cases. [Evidence](../protocols/CHECKPOINTS.md) |
| 56 | Market Network redesign | Verified | Same-host loss-of-acknowledgment and two-instrument partition replay coexist with the original network explorer. [Evidence](../protocols/partition-results.json) |
| 57 | Market Observatory within authorized access | Partial | Four more permitted opening prefixes. Independent reconstruction checked 353 checkpoints. Operator imports are local. Full-day multi-venue historical fidelity remains unverified. [Evidence](../orbit/research/HISTORY.md) |
| 58 | Expanded historical reconstruction where possible | Partial | Four more permitted opening prefixes. Independent reconstruction checked 353 checkpoints. Operator imports are local. Full-day multi-venue historical fidelity remains unverified. [Evidence](../orbit/research/HISTORY.md) |
| 59 | Market realism study | Verified | Sparse synthetic sample, historical split, sampling sensitivity and explicit calibration limitation. [Evidence](../orbit/research/REALISM.md) |
| 60 | Quant Studio integration | Verified | Prior forecasting and strategy modes preserved; the shared ledger panel exposes delivered observations, decisions and fills. Historical and simulated samples remain labeled. [Evidence](../public/orbit/finance.mjs) |
| 61 | Strategy Lab integration | Verified | Prior forecasting and strategy modes preserved; the shared ledger panel exposes delivered observations, decisions and fills. Historical and simulated samples remain labeled. [Evidence](../public/orbit/finance.mjs) |
| 62 | Derivatives Studio redesign | Verified | Retained numerical models, rotation, masked nodes, heatmap, exact-point comparison and new Orbit surface colors. Prices and Greeks have independent numerical checks. [Evidence](../public/quant/verification.json) |
| 63 | Risk Office redesign | Verified | Human account, venue selection, review and confirmation, ledger, risk checks and fixed-inventory shock. Historical/bar and private modes remain separately identified. [Evidence](../public/orbit/finance.mjs) |
| 64 | Trading Desk redesign | Verified | Human account, venue selection, review and confirmation, ledger, risk checks and fixed-inventory shock. Historical/bar and private modes remain separately identified. [Evidence](../public/orbit/finance.mjs) |
| 65 | The Analyst V3 | Verified | 130 deterministic assertions and a separate local model study with 18 authored questions. Both favorable and failed citations are reported. [Evidence](../orbit/ANALYST.md) |
| 66 | Analyst evaluation | Verified | 130 deterministic assertions and a separate local model study with 18 authored questions. Both favorable and failed citations are reported. [Evidence](../orbit/ANALYST.md) |
| 67 | Research Notebook | Verified | Versioned guest records, search, notes, duplication, comparison, bookmarks, restore and export. User-selected private import enforces authentication, CSRF, ownership and quota. [Evidence](../institution/lab/test_notebooks.py) |
| 68 | Research figure export | Verified | SVG/PNG figures, CSV events or results, JSON evidence or complete checkpoints, Markdown summary and exportable notebook bundles. [Evidence](../public/orbit/exports.mjs) |
| 69 | Headless simulation runner | Verified | Node runner uses the shared simulation, accepts configuration, checkpoint, manual instruction and branch, and emits digest, events and reconciliation. [Evidence](../orbit/headless.mjs) |
| 70 | Updated research reports | Verified | Ten research articles with measured results, figures, limitations and reproduction instructions. [Evidence](../public/data/orbit-reports.json) |
| 71 | Updated case study | Implemented | Architecture, financial semantics, UI decisions, findings and source-linked walkthrough. [Evidence](ORBIT.md) |
| 72 | Updated developer curriculum | Implemented | Domain curriculum, diagrams, debugging and independent construction tasks, separate answers and interview prompts. [Evidence](../STUDY_GUIDE.md) |
| 73 | Updated interview materials | Implemented | Domain curriculum, diagrams, debugging and independent construction tasks, separate answers and interview prompts. [Evidence](../STUDY_GUIDE.md) |
| 74 | Regression test results | Verified | Native differential and sanitizer, WASM, private PostgreSQL, protocol and cross-browser suites. Reproduction commands are in the workflow. [Evidence](../.github/workflows/verify.yml) |
| 75 | Simulation correctness evidence | Verified | Native differential and sanitizer, WASM, private PostgreSQL, protocol and cross-browser suites. Reproduction commands are in the workflow. [Evidence](../.github/workflows/verify.yml) |
| 76 | Network verification evidence | Verified | Native differential and sanitizer, WASM, private PostgreSQL, protocol and cross-browser suites. Reproduction commands are in the workflow. [Evidence](../.github/workflows/verify.yml) |
| 77 | Security verification | Verified | Full reachable Git audit, bounded public computations, read-only historic evidence and isolated private imports. This is scoped verification. [Evidence](../SECURITY.md) |
| 78 | Data provenance updates | Verified | Public aggregate sources, provenance, transformations and retention limits. [Evidence](../DATA_MANIFEST.md) |
| 79 | Actual desktop screenshots | Verified | Remote browser captures at desktop and mobile widths. [Evidence](media/v03/) |
| 80 | Actual mobile screenshots | Verified | Remote browser captures at desktop and mobile widths. [Evidence](media/v03/) |
| 81 | Repeated performance measurements | Verified | Alternating three-run-per-build matched Lighthouse on both sites, deferred-start probes, rendering trials and measurable heap. [Evidence](evidence/v03/) |
| 82 | Accessibility evidence | Partial | Keyboard and touch flow tests and automated contrast/structure checks. Physical device and human screen-reader review require separate access. [Evidence](../tests/orbit-browser.mjs) |
| 83 | Public deployment | Verified | The production browser exercised stepping, replay and the quantitative/engine studies. All 136 served assets matched their Git blobs. [Evidence](evidence/v03/) |
| 84 | Updated portfolio card | Verified | Published after the application release. Only the OrderFlow TSX component and its scoped CSS changed. The live miniature filled 12 shares and reset on mobile; unrelated project routes remained present. [Evidence](../portfolio/orderflow-card.patch) |
| 85 | Versioned source archive | Verified | The release builder checks every ZIP member against Git, sets commit-time timestamps and computes SHA-256 for both downloads. [Evidence](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0) |
| 86 | Versioned public build archive | Verified | The release builder checks every ZIP member against Git, sets commit-time timestamps and computes SHA-256 for both downloads. [Evidence](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0) |
| 87 | SHA-256 checksums | Verified | The release builder checks every ZIP member against Git, sets commit-time timestamps and computes SHA-256 for both downloads. [Evidence](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0) |
| 88 | Final feature acceptance matrix | Implemented | This matrix maps the ninety requested deliverables to evidence and scope. [Evidence](ORBIT_ACCEPTANCE.md) |
| 89 | Reproduction and maintenance instructions | Implemented | Clean build, regeneration, research reproducibility, private setup and recovery procedures. [Evidence](ORBIT.md#reproduce) |
| 90 | Explicit remaining limitations | Implemented | Explicit delivery boundaries are listed below. [Evidence](ORBIT_ACCEPTANCE.md#external-boundaries) |

## External boundaries

| Status | Capability | Boundary |
|---|---|---|
| Blocked | Real external brokerage confirmation | Requires an authorized private paper account and credentials. No real-money orders, account creation or live automated routing occurred. |
| Blocked | Redistribution of restricted feeds | Additional Nasdaq/LOBSTER observations stay outside the repository. A public right to redistribute raw order records has not been established. |
| Partial | Distributed failover and protocol coverage | Reproducible same-host loopback experiments, selected FIX/OUCH/ITCH messages and stateful journaling. Multi-host consensus, exchange certification and persistent wire-session resumption were not established. |
| Partial | Historical and derivatives calibration | FI-2010 forward-label evaluation and synthetic option surfaces have documented definitions. A licensed observed options surface and a calibrated multi-venue historical replica remain unavailable. |
| Partial | Scale and assistive technology | Verified at the configured small synthetic population. Hundreds or thousands of live actors, physical mobile devices, independent human screen readers and production exchange capacity remain unverified. |
| Partial | Model generalization | Public tools are deterministic. The private language model selects verified research excerpts and can choose an irrelevant citation. |

[Original v0.2 acceptance and preserved release evidence](../ACCEPTANCE.md) · [Case study and reproduction](ORBIT.md)

## Final production verification

The application release is [d7f79da453](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0). The portfolio card is [eedc3db88f](https://github.com/medhanshxverma/portfolio/commit/eedc3db88f6a087f47bdae169b60d9b5ad013149). Its two-file diff preserves the introduction, résumé, writing, PitchVision, Faultline and The Playground. The verified public application tree contains 136 files. The tagged ZIPs were checked entry by entry and their downloaded SHA-256 values matched the local originals.

[Application publication](https://github.com/medhanshxverma/orderflow/actions/runs/47453427380) · [Portfolio publication](https://github.com/medhanshxverma/portfolio/actions/runs/47454120884) · [Both live sites](https://github.com/medhanshxverma/orderflow/actions/runs/47454703234) · [Production scores](evidence/v03/production-portfolio.json) · [Deployed file digests](evidence/v03/served-files-portfolio.json)

| Deployed site | Lighthouse performance, all three | Accessibility, all three | CLS, all three |
|---|---|---|---|
| orderflow | 100, 100, 100 | 100, 100, 100 | 0, 0, 0 |
| portfolio | 99, 100, 100 | 100, 100, 100 | 0.00547, 0.00547, 0.00547 |

[Desktop application](media/v03/orderflow-desktop.png) · [Mobile application](media/v03/orderflow-mobile.png) · [Live Theatre](media/v03/theatre-desktop.png) · [Portfolio card](media/v03/portfolio-card.png) · [Mobile portfolio card](media/v03/portfolio-mobile.png)

## Independent production repeat

Across six postpublication mobile Lighthouse trials per site, OrderFlow scored 88–100 for performance with zero layout shift in every trial. The portfolio scored 90–100 with cumulative layout shift at or below 0.00547. Both scored 100 for accessibility in all six trials. One earlier cold OrderFlow visit timed out on the first simulation step. The unchanged test passed on retry, and three fresh mobile sessions each advanced from step 200 to 201. The cause of the initial timeout remains undetermined. [Repeat measurements](https://github.com/medhanshxverma/orderflow/blob/main/docs/evidence/v03/production-repeat.json) · [Unchanged test retry](https://github.com/medhanshxverma/orderflow/actions/runs/47454375943/attempts/2) · [Cold-session diagnostics](https://github.com/medhanshxverma/orderflow/actions/runs/47454703234)
