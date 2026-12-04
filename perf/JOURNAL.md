# Research Journal

Seven independent engineering studies examine different parts of OrderFlow. Each names the unit of observation and its evidence. The implementation, experiments and documentation were produced with Codex assistance under Medhansh Verma's product direction.

## The Cost of a Match

**How much does the index layout affect the same stream of commands?** The original study paired list and slot-linked queues over six synthetic workloads. The extension holds the slot-linked queue idea constant and compares sparse price trees with direct indexing over a bounded tick window. The figure reports five trial medians and ranges for 10 million commands per trial. The one-symbol burst reached 9.62M commands/s on the sparse index and 10.33M on the dense index. Eight interleaved symbols increased memory use and reduced median throughput on the same single thread. The cancellation-wave advantage of the dense index was below 1% at the median; it lost two paired trials.

![Millions of commands per second by index and workload](figures/matching.png)

**Reproduce.** Run `python3 perf/run.py --output /tmp/orderflow-perf`. The raw file includes configurations, source digests, clock boundaries, allocation counts and the observed tails. Values apply to the specified traces and host. [Method and limits](README.md) · [C++ driver](benchmark.cpp) · [Original trials](../public/data/benchmark.json) · [Extension trials](measurements.json)

## Anatomy of Liquidity

**What happens to the cost and fill rate when a taker increases its size?** Starting at each of 128 snapshots in the deterministic public tape, start a **fresh** WASM book, place one synthetic resting maker per populated aggregate level, then submit exactly one market order. Repeat for both sides and six quantities. No orders arrive during the sweep. Match prices, sizes and expired residuals were checked against an independent integer sweep for all 1,536 branches. Slippage in basis points is the signed difference between filled VWAP and the starting best opposing quote, divided by that quote and multiplied by 10,000. A partial order contributes its filled shares to VWAP; the unfilled shares are reported separately.

![Median cost relative to best quote by requested shares, for synthetic buys and sells](figures/liquidity.png)

All 128 synthetic 25-share buys and sells filled at the touch. At 1,000 shares the median cost relative to the touch reached 1.625 bp for buys and 3.120 bp for sells, with every order still filled. At 2,000 shares, none of the 128 buys filled in full; the median fill fraction was 79.5%. Forty-eight sells filled in full, with a median fill fraction of 93.5%. Midpoint cost also includes the initial spread. The 128 frames share one dependent synthetic trajectory. These descriptive medians have no sampling interpretation for real markets. Queue priority within a level, market response and historical trading outcomes remain outside the experiment.

**Reproduce.** Run `node perf/liquidity.mjs /tmp/orderflow-liquidity.json`. [Sweep and independent check](liquidity.mjs) · [Per-branch results](liquidity.json) · [Tape generator](../history/generate.py) · [Historical reconstruction study](../history/README.md)

## Can the Book Predict the Market?

**Which forecasts improve over a chronological prior?** The first FI-2010 anchored auction-inclusive fold supplies one training day and one following test day. The exploratory study used 47,155 retained training observations, then 44,848 next-move labels with identifiable signs. All four static classifiers predicted the stationary class at the argmax threshold. Accuracy was 74.80% and macro F1 was 0.2853. The forest improved Brier loss from 0.4099 to 0.3981. The confusion counts below make the loss of directional recall visible.

![Random forest confusion matrix on FI-2010 showing all predictions in the stationary column](figures/forecast.png)

A supplied-label alignment diagnostic preceded the chosen target. Opposing normalized quote changes were excluded using outcomes, pooled instrument boundaries are unavailable and the study covers one test day. The separate synthetic sequence experiment has a known encoded dependency and cannot establish transfer to historical data. See the study for the true data sources, credits, model configurations and test metrics.

**Reproduce.** Use the CF1 acquisition and model evaluation commands in the quantitative runbook. Its steps preserve the original train/test partition. [Runbook](../quant/README.md) · [Model code](../quant/fi_study.py) · [Reported estimates and limitations](../quant/RESEARCH.md) · [FI-2010 creators' dataset](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649)

## When Alpha Disappears

**How much do execution assumptions change a backtest on the same fills?** A long-only EUR/USD momentum rule waits for eligible daily observations, delays execution by one observation and caps each fill. Over the 2023–2024 study window the same 121 fills returned −0.879% before transaction costs. At a 2 bp commission, after the modeled spread and slippage, the net return was −1.157%. Increasing commission to 25 bp deepened it to −2.756%. Indicative daily H.10 fixes are not executable quotes. The historical measurement covers the tested period, publication lag and sizing assumptions.

![Net and before-cost simulated returns across commission settings](figures/strategy.png)

**Reproduce.** Run `node quant/verify.mjs` as described in the quantitative runbook with the reference fixtures present. The account marks cash and inventory at each step and checks the realized/unrealized/fees identity. [Portfolio engine](../public/quant/portfolio.mjs) · [Study](../quant/RESEARCH.md) · [Measured scenarios](../public/quant/verification.json) · [Board of Governors H.10 releases](https://www.federalreserve.gov/releases/h10/)

## The Mathematics of Uncertainty

**How close do numerical option values come to an independent reference?** The reference call has spot and strike 100, one year, 20% volatility, 5% rate and zero yield. The implemented analytical price was 10.450576. From 16 to 1,024 CRR steps, absolute error decreased from 0.123925 to 0.001945 USD per unit. An independent QuantLib 1.44 fixture set of eight European scenarios found maximum absolute price error below 0.000008 USD per unit. In the seeded 16,000-path Monte Carlo run, the estimated standard error was 0.08105 USD. Antithetic pair means are the independent sampling units for this estimate.

![CRR European call absolute error at four increasing step counts](figures/pricing.png)

The numerical reference does not verify the choice of market model. Monte Carlo sampling uncertainty excludes model, calibration and discretization error. Discrete barrier monitoring may miss crossings between steps.

**Reproduce.** Run `node quant/verify.mjs` and regenerate independent fixtures using the commands in the quantitative runbook. [Pricing implementation](../public/quant/pricing.mjs) · [QuantLib generator](../quant/validate_pricing.py) · [Results](../public/quant/verification.json) · [CRR paper](https://doi.org/10.1016/0304-405X(79)90015-1)

## One Market, Many Machines

**Which acknowledged commands survive a local process failure?** Two symbol-specific native matchers communicate over local IPC. The committing SQLite transaction verifies the writer generation, stores the command and receipt, and advances a hash chain. The async replica copies verified outcomes into a second local database. In the recorded 20 checks, all 16 initially acknowledged outcomes reconciled, zero duplicate logical outcomes occurred and replica lag reached 16 before catching up. The figure plots the value actually recorded at each checkpoint. Its rows include different components and symbols.

![Reported lag, peaking at 16 commands before the local replica catches up](figures/recovery.png)

The experiment injects process death before or after commit, drops a gateway reply and promotes a new generation. Corrupt derived state is discarded and truncated authoritative history blocks replay. Both databases and the coordinator share one host. Whole-host loss, real cross-host partition tolerance and quorum leadership remain untested. The recorded timing series is illustrative.

**Reproduce.** Build the native CLI and follow the cluster experiment command in the private environment runbook. [Failure laboratory](../institution/cluster/lab.py) · [Evidence](../public/data/institution.json) · [Private environment](../institution/README.md)

## From C++ to the Browser

**What does the browser-compatible engine cost at different output boundaries?** The shared compiled workload ran 100,000 synthetic commands after one warm-up. Each run generated 92,277 fills. For slot queues the median was 13.066 ms native and 18.693 ms in Node-hosted WASM. For list queues it was 12.528 ms native and 23.388 ms in WASM. The original study's warmed loop includes command generation, matches and event production. The chart's whiskers show all five measured values.

![Native and Node-hosted WebAssembly runtime for list and slot queues](figures/runtimes.png)

In the separate full-book JSON study, the production WASM ABI encoded the same total bytes as native for each seed, with median throughput of 193,498 and 264,339 commands/s respectively. Native also accumulates a small event checksum; JS calls WASM once per command. These differences prevent attributing the entire gap to code generation. Network transfer, browser scheduling, text decoding and DOM rendering are outside both experiments. The repository's native/WASM parity test compares complete structured frames.

**Reproduce.** Run the runtime experiment commands in the project README for the shared workload, and `python3 perf/run.py --output /tmp/orderflow-perf` for the wire study. [Shared C++ trial](../engine/trials.hpp) · [Runtime harness](../scripts/runtime-bench.mjs) · [Recorded runtime trials](../public/data/runtimes.json) · [Wire study](README.md) · [ABI](../public/engine-api.js)
