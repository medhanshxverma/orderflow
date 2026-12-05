# OrderFlow · Behind every trade

## Market Dynamics Edition

[Read the V3 engineering case study](ORBIT.md) for the computational architecture, mode-specific interaction design, quantitative findings and reproduction steps.

A queue of resting orders contains information that a line chart hides. At the same price, two traders can have different fill outcomes because one arrived first. OrderFlow makes that difference inspectable. Medhansh Verma specified an educational exchange where a visitor can place a hypothetical order, inspect its history, and replay the same commands in a native program. The project connects that experiment to historical reconstruction, quantitative evaluation and a private failure laboratory.

## From a ticket to an execution

```text
Public client                         Private local lab
ticket / experiment                   authenticated owner → PostgreSQL workspace
   ↓                                     reviewed fake ticket → synthetic account
Worker → C++20/WASM                    private operator → broker adapter
   ↓
event stream + displayed book         gateway → symbol shard → native C++
   ↓                                                ↓
queue blocks / inspector / fork                 durable log → replica

Historical feed → decoder → recorded depth       Training inputs → measured studies
                → local replay export                         → public aggregate evidence
```

Each public simulation runs a bounded single-instrument session. Prices use integer units of one ten-thousandth. Opposing orders fill at the resting price under continuous price-time priority. A quantity reduction retains the maker's priority, while an increase or price change reenters at new priority. Iceberg replenishment moves the next slice to the tail. Command retry identity is separate from an order's logical identity. A fill-or-kill preflight checks eligible volume before mutation. [Contract](MATCHING.md)

The independent oracle scans admitted orders and ranks eligible makers for each fill. The baseline uses ordered price maps, list-based FIFO queues and average-constant-time ID lookup. The alternative shares the baseline's matching logic and replaces list nodes with contiguous previous/next slot arrays. Both maintain sparse price maps. A slot lookup survives growth of the order vector. The event stream records fills, expirations, reductions and replenishments for the browser inspector. The differential test compares command disposition, the exact event sequence and the order records on every generated command. [Oracle](../engine/reference.hpp) · [Baseline](../engine/book.hpp) · [Slot index](../engine/pool.hpp) · [Test](../tests/differential.cpp)

In the browser, the compiled C++ implementation runs in a Worker. The i64 call boundary uses BigInt and serializes identifiers as decimal strings. A parity fixture includes an order ID above JavaScript's safe-integer boundary. Branching preserves the original command prefix. A branch from a historical aggregate builds a hypothetical queue because the original within-level order positions cannot be recovered from that snapshot. [WASM boundary](../engine/wasm.cpp) · [Parity check](../tests/parity.mjs) · [Session](../public/session.js)

## What a layout change bought

The recorded native experiment used Apple clang 21.0.0 at `-O2` on an Apple M5. Six workloads, three command counts, two indexes and five measured seeds produced 180 trial records. A fresh book processes each 1,000-command batch. The million-command settings repeat batches and do not build a million-resting-order book. Timing includes event handling and clock instrumentation in the driver. It excludes network transit, persistent replication and browser rendering.

| Million-command workload | Baseline median commands/s | Slot-index median commands/s | Difference in medians |
|---|---:|---:|---:|
| Alternating placement and cancellation | 11,397,600 | 12,887,400 | +13.1% |
| Aggressive orders | 8,595,070 | 9,327,780 | +8.5% |
| Mixed | 8,491,540 | 8,728,120 | +2.8% |

The mixed million-command trial at seed 44 favored the baseline despite the median advantage for the slot index. The cancellation workload generates no trades. Describing these numbers as executions per second would misstate the measurement. Data layout is one plausible explanation, but allocator instrumentation and cache hardware counters would be needed to attribute the difference. [Benchmark code](../tests/benchmark.cpp) · [Raw trials, flags and revision](../public/data/benchmark.json)

## Reading an exchange feed as evidence

The historical decoder applies observed changes to referenced resting orders. A non-displayed print cannot decrement a displayed maker merely because it carries a trade price. The study took an 8 MiB compressed prefix of a 5.51 GB Nasdaq sample. It admitted 726,443 complete frames and reconstructed 5,103 open orders at the end of the prefix. It reported 201,906 ancillary frames outside its semantic coverage. Full-session correctness and an independent Nasdaq depth comparison remain open.

The GOOG LOBSTER sample gave an independent check at each adjacent supplied snapshot. For each price visible in both truncated regions, the signed message should explain the depth change. On June 21, 2012 this produced 2,962,213 comparisons across 147,916 paired rows, with zero discrepancies. Liquidity newly exposed beyond the old visible boundary cannot be inferred from the preceding truncated view. Private imports preserve that distinction. The public landscape uses an independently generated synthetic tape. [Research and reproduction](../history/README.md) · [Source ledger](../history/manifest.json)

## What the models failed to predict

The exploratory FI-2010 study used two successive days from the auction-inclusive first anchored fold. A label-alignment diagnostic motivated a new target: the identifiable sign of the **next** midpoint move using changes in available normalized quotes. Opposing bid/ask directions can leave that sign ambiguous; 245 such test transitions were excluded. The study retained 47,155 training observations and 44,848 test observations. All four static classifiers selected the majority class at the argmax threshold, achieving accuracy 0.7480 and macro F1 0.2853. The random forest lowered multiclass Brier loss from 0.4099 to 0.3981 relative to the training prior. This exploratory day and its conditional test population provide no evidence of tradable directional alpha. [Study report](../quant/RESEARCH.md) · [Code](../quant/fi_study.py)

A separate delayed FX momentum rule traded indicative daily observations in a constrained simulation. Before costs the same fills returned −0.879%. With a two-basis-point commission plus modeled spread and slippage, net return was −1.157% over 121 fills. The ledger reconciled cash and marked inventory with realized and unrealized P&L and fees. A real fill would require actual executable liquidity and contemporaneous access to the prices. [Ledger](../public/quant/portfolio.mjs) · [Selection and assumptions](../quant/RESEARCH.md)

## Numerical checks independent of the implementation

The derivatives library prices continuous-yield European options, a recombining CRR lattice and seeded Monte Carlo paths. Parity checks couple call and put values, and finite differences test sensitivities. Eight independently generated QuantLib 1.44 European scenarios produced a maximum absolute price difference of approximately 0.000007953 USD per unit. For the one-year 100-strike at-the-money call in the test configuration, the 16-step CRR value was 10.326651 and the 1,024-step value was 10.448631, against analytical 10.450576. The path experiments report pair-level Monte Carlo standard errors. Discrete barrier observation and model misspecification sit outside those intervals. [Library](../public/quant/pricing.mjs) · [Independent fixtures](../quant/validate_pricing.py) · [Measured errors](../public/quant/verification.json)

## Recovering a command whose reply was lost

The private cluster runs independent native matchers for two symbols behind a local IPC gateway. Each shard appends the command and its native output and advances a hash-linked head in a generation-fenced SQLite transaction. Acknowledgment follows commit. The standby consumes committed results asynchronously into a second database. The recorded trace exercised 20 checks. All 16 initially acknowledged outcomes reconciled, with zero acknowledged outcomes lost and zero duplicate logical outcomes in the run. The replica lag reached 16 and then returned to zero. Recovery discarded a corrupt derived snapshot and stopped on a truncated authoritative log.

A second, account-bound collateral experiment recorded 26 checks across six frames. It tracked two gateways and two native shards against a shared ledger, conserving $100 of synthetic cash and ten shares during the tested command retries and process failures. [Collateral evidence](../public/data/collateral.json)

This experiment covers process failures on a shared host. The coordinator and both databases share a failure domain. SQLite serializes commits across symbols, and process startup contributes to the recorded recovery time. Host or disk loss, network partitions between independent hosts and consensus elections require different experiments. [Cluster implementation](../institution/cluster/lab.py) · [Failure recording](../public/data/institution.json)

## Keeping the guest and private environments separate

The public guest application runs synthetic fills and serves public research evidence. Private Django accounts use session authentication, CSRF protections and owner-scoped database access. The verification includes cross-owner workspace operations, fake ticket review and confirmation, expiry/logout, and read-only Analyst selection. The Analyst can select authorized records and return their citations. Codex also tested CPU-only Qwen2.5-0.5B through the authenticated private API. Supplying all eleven evidence events yielded zero correct event choices on three prompts. A three-candidate shortlist and changed question position yielded five correct choices across six prompts. All six returned excerpts exactly matched the selected source, including the wrong selection. Account exports before and after the query sequence matched. [Local inference evidence](../institution/evidence/INFERENCE.md)

The public application has no broker execution route. Private broker code validates account identity, limits, current state, expected instrument and client ID. A fake account and mocked adapter responses exercise the state transitions. Credentialed paper connectivity and live brokerage connectivity are unverified. Live execution remains disabled by default, and the recorded studies contain no real-money trades. [Private views](../institution/lab/views.py) · [Security tests](../institution/lab/tests.py) · [Risk checks](../institution/broker/core.py) · [Analyst](../institution/lab/analyst.py)

## Extending the performance boundary

The [extended native study](../perf/README.md) tested a fixed 4,096-tick price array against the sparse slot-linked index with the same matching contract. In five ten-million-command runs per configuration, a narrow single-symbol burst reached median throughputs of 10.33M commands/s with the bounded dense index and 9.62M/s with sparse indexing. For eight interleaved symbols on one thread, their median process peaks were 5.27 and 4.25 MiB. Full-book JSON after every command reduced sparse native throughput to 264,339 commands/s in a separate 2,000-command case. Emitting all receipts with one full-book checkpoint per session processed 1.74M commands/s. The changed wire contract transfers responsibility for intermediate state to the consumer. [Raw measurements](../perf/measurements.json) · [Seven journal reports](../perf/JOURNAL.md)

## Questions left open

- Repeat benchmark configurations on a second CPU and compiler, recording allocation counts and counters for cache misses. Add larger price ranges and more realistic cancellation distributions.
- Extend the historical decoder's semantic coverage and compare full-session reconstructed depth against an independently authorized reference.
- Freeze the forecasting protocol before scoring additional days. Obtain explicit instrument boundaries for sequence work and study transfer across assets and venue regimes.
- Extend sensitivity validation for path-dependent derivatives and quantify discretization error separately from Monte Carlo sampling error.
- Test host-level durability only after defining a multi-host write and acknowledgment protocol. Treat broker connectivity as a separate authorized integration milestone.

## Attribution and résumé drafts for review

Medhansh authored the product specification and directed the project, including the Matching Floor, Order DNA and Fork the Market interactions. Codex assisted with implementation, executed the recorded experiments, and drafted the documentation. External sources supply data, protocols, numerical references and standard methods. No claim is made about independently completed exercises, peer review or university sponsorship. Use the [acceptance matrix](../ACCEPTANCE.md) to check the latest verified coverage.

Possible project bullets for Medhansh's review:

- Directed an AI-assisted C++20 and WebAssembly market microstructure laboratory with interactive order lifecycles, deterministic replay and independently checked price-time matching.
- Specified a historical liquidity research workflow. Its streaming decoder processed 726,443 Nasdaq ITCH frames and its LOBSTER validator found zero mismatches in 2.96 million overlapping visible-depth comparisons on one GOOG trading day.
- Evaluated FIFO queue layouts in an AI-assisted study of 180 measured native trials. The slot-based index processed a median 12.89 million commands/s on the million-command alternating-cancellation workload on one Apple M5 host.

To claim personal implementation or experimental ownership later, replace the attribution only for work you actually repeat or independently modify and can demonstrate. The master résumé is outside this project.

## What changed under sustained load

In v0.1 a million-command timing run comprised many short sessions. A single book retained every admitted identity. The native v0.2 experiment changes the ownership contract so that a maker's logical ID survives slot recycling. The writer removes the index link, archives the terminal record and returns the integer slot to its own free stack. A separate monotone watermark prevents an evicted order or command from being executed as new. The guest retains the original session contract. [Walk through one admission, retry and retirement](CONTINUOUS.md)

At 512 outstanding orders, the repeated-session baseline sustained 7.06 million commands/s versus 6.46 million in the new mode under the same reset schedule. Keeping that new book open raised the measured rate to 9.35 million. An 8,192-order continuous book sustained 7.85 million. Both the extra archival cost and the advantage of eliminating repeated setup matter when interpreting this comparison. The driver exercised cancellation and posting. Disk commits, market sweeps and browser drawing have separate costs. [All twenty measurements](../perf/continuous.json)

## What changed under independent checks

A kill between durable commit and reply left a valid acknowledgment unread on an IPC channel. The v0.1 gateway attributed that reply to its next caller. V0.2 checks a fresh transport correlation ID on each attempt and retains the durable command ID across retries. The tagged reproducer distinguishes incorrect response routing from loss of the underlying order. A separate browser-worker regression also caught a successful two-command batch returning events only for its final command. [Gateway reproducer and experiment](../institution/evidence/RELIABILITY_V2.md) · [Worker fixture](../tests/worker.mjs)

Two decoders agreed on observable live orders and price levels at 263 checkpoints across three Nasdaq session openings. The 116.6 million LOBSTER cell comparisons cover transitions visible within the supplied depth. Hidden queues, discarded terminal bytes and intervals between checkpoints impose different limits on inference. [Historical coverage](../history/V02.md)

The original FI-2010 majority result still matters. On four later, separately held-out days, changing training weights and fixing a decision threshold before evaluation recovered some directional recall. Only about one in five down or up calls from the balanced forest was correct. The experiment separates predictability, probability calibration and the cost of acting on a signal. [Chronology, baselines and failure analysis](../quant/v02/REPORT.md)

**Additional résumé wording for review.** “Directed an AI-assisted exchange laboratory that compared bounded and sustained native matching, reproduced a misrouted acknowledgment, and tested 8,192 resting orders across continuous 262,144-command trials.” Attribution depends on the work the presenter can personally explain and reproduce.
