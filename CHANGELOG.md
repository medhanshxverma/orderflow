# Development history

## Initial public research release · 2026-12-04

- Established the matching contract and persistent records. Implemented an independent oracle, a price-time baseline and intrusive FIFO queues after the baseline passed its checks.
- Compiled the real engine to WebAssembly and verified a shared native/browser corpus, including 64-bit IDs, retries, partial fills and restore.
- Parsed a bounded historical ITCH prefix, checked LOBSTER visible-depth deltas and exported local replay snapshots. Built the Matching Floor, Order DNA, replay heatmap, synthetic forks, market experiments and benchmark room.
- Evaluated chronological forecasts, published the negative historical classification result, tested executable backtests and cross-checked numerical options and sensitivities against QuantLib.
- Separated public synthetic trading, private accounts, manual broker operators and read-only model inference. Recorded process-level recovery, duplication and fencing checks.
- Published the guest application to GitHub Pages. Desktop and mobile QA led to an explicit chart footprint and static initial homepage. The portfolio addition uses an isolated miniature WASM session.
