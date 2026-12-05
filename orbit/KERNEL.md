# Running an artificial market day

At the default seed, ten participants opened three venues, submitted 157 orders, completed 55 trades for 330 shares and closed every outstanding reservation. Four orders were rejected. The institutional buyer received 51 of 56 requested shares. All ten accounts together still owned 1,400 shares. Their cash plus the fee account still totaled USD 1,000,000. These figures describe one configured synthetic day. The multi-seed study compares execution policies under thicker and thinner provision. [Executed checks](kernel-verification.json) · [Comparative studies](research/)

## Run and inspect

From the repository root, run the following with Node 24+ and the included C++/WASM binary. The parity test also needs the native CLI produced by the existing Makefile.

```sh
node orbit/headless.mjs
node orbit/headless.mjs --steps 200 --snapshot /tmp/orbit-open.json
node orbit/headless.mjs --restore /tmp/orbit-open.json --branch afternoon --events /tmp/orbit-events.ndjson
make native
node orbit/verify-kernel.mjs
node orbit/kernel-bench.mjs
```

Pass a JSON config file with `--config`. A minimal comparison input is `{"seed":1579,"policy":"POV","router":"fee","parentQuantity":80}`. A restore can take a single additional manual instruction with `--manual ticket.json`. A buy limit for two shares at USD 99.98 would be `{"orderType":"limit","venueId":"OFX","side":"buy","quantity":2,"price":999800}`. Checkpoints capture the current scheduler position, so a headless restore commences at exactly that position. Synthetic session time omits civil time and has no relation to local benchmark durations.

```mermaid
flowchart LR
  A[Venue sample] --> B[Delayed consolidated feed]
  B --> C[Delivery to one participant]
  C --> D[Agent decision]
  D --> E[Account reservation]
  E --> F[Scheduled order arrival]
  F --> G[C++ continuous matcher or uniform-price auction]
  G --> H[Authoritative two-sided ledger]
  H --> I[Delayed execution report]
  I --> D
```

## State and time contract

The binary min-heap orders tasks by the pair of integer simulated milliseconds and insertion sequence. Equal timestamps resolve by insertion sequence. All newly scheduled internal tasks during a step require a positive integer delay. A phase transition and its causally dependent child events execute within one task. Stopping after a batch leaves the heap untouched for the next call. A session admits at most 10,000 scheduler steps, 2,048 pending tasks, 40,000 canonical events and 96 external command/branch inputs. The longest configurable trading interval is 850 simulated milliseconds, plus drain time for in-flight reports. Zero-delay loops are excluded at the scheduling boundary. [Rules and binary heap](../public/orbit/kernel-rules.mjs) · [Kernel](../public/orbit/kernel.mjs)

| Canonical field | Authority and units |
|---|---|
| Schema, session, branch, event ID | Kernel v1. Event IDs are session/branch-scoped. The shared prefix retains its originating branch ID after a fork. |
| Simulated time and scheduler sequence | Integer logical milliseconds and heap insertion order. Neither comes from a wall clock. |
| Parent IDs and correlation ID | Emitting component attaches recorded antecedents. A parent or child order, fill, report, quote publication and delivery can be followed across the recorded DAG. The references describe explicit dependencies. |
| Participant, venue, instrument | Shared synthetic participant registry, one of OFX/LUX/ARC, and the single hypothetical ORB stock. Order IDs are decimal strings unique across this instance. |
| Continuous command and sequence | Each independent C++ venue owns its command and event sequences. Use venue ID with either local sequence. Its ABI accepts lossless decimal IDs. |
| Auction fills | The dedicated uniform-price module authoritatively allocates eligible orders. Its trade origin is `uniform-price-auction`; continuous matches have origin `cpp-continuous`. |
| Trade and accounting references | Kernel creates one trade ID and books the matched buyer, seller and fee account once. Events include actual price, shares and both order IDs. |
| Historical, rendering and measured execution clocks | None participate in logical state or seeded decisions. Benchmark times use Node's monotonic `performance.now()`. Historical feed tools retain source-specific timestamps. |

A worker receives a fresh independent matcher per venue. If a host exception interrupts a batch, the instance refuses further reads and writes until recovered. The asynchronous recover method reconstructs the last successful external-input boundary on fresh matchers. An injected host failure test checks full pre-batch state equality and the next 400 scheduler tasks. `createKernel({engineFactory,config})` and `restoreKernel({engineFactory,snapshot})` are asynchronous. A live instance provides `step(n)`, `manual(ticket)`, `view()`, `snapshot()`, `audit()` and asynchronous `branch(id,overrides)`. A view returns the latest 120 events, 48 order records and each participant's working orders, plus depth samples, history, observations and metrics. Full payloads, command tapes and the unabridged bounded archive are available in the snapshot. Multiple calls to `view()` cannot change the simulation. [Worker entry point](../public/orbit/worker.mjs) · [Headless runner](headless.mjs)

## Information boundaries and scenario design

The exogenous reference process owns its own 32-bit LCG. Each stable actor ID keys a distinct decision stream and a distinct network jitter stream via seed hashing. The optional 0–4 additional noise traders leave the persistent participants' initial streams unchanged. Exogenous reference draws occur at fixed 32-ms intervals. Different fills may subsequently change an agent's activity and consumption of its own stream. The eight scenario presets share a rule set. Two presets spotlight the opening and closing of the same underlying day. The news scenario adds a configured signed reference shock at a scheduled midpoint update. The interruption scenario explicitly initiates an intra-session collection period and reopening cross.

Each venue periodically samples its own C++ book. The sampled book reaches the consolidator after one, two or three simulated milliseconds depending on venue. These packets include their venue-specific as-of timestamp. The consolidator broadcasts snapshots every 12 ms. Each agent sees a snapshot only after its own additional information delay. Decisions cite that delivery. The agent uses its reported holdings and pending child quantities. Original account balances and reservations remain authoritative in the gateway so asynchronous decisions cannot spend twice. A new aggressive order uses delivered opposite quotes with a five-tick market collar. The router excludes stale observations older than 70 ms. Changing a branch's latency affects messages scheduled after the change. Already-enqueued messages keep their original arrival times.

| Role | Observable policy |
|---|---|
| Two market makers | Quote around delivered reference with an inventory adjustment and seeded spread width. Refresh previously reported orders across three venues. |
| Liquidity taker | Seeded side and size, routed aggressively against delivered liquidity. |
| Fundamental trader | Compare delivered reference with its observed consolidated midpoint. |
| Momentum and mean reversion | Follow the last observed midpoint change or fade the gap to the original reference. |
| Institutional buyer | Run Immediate, TWAP, fixed-profile VWAP, 22% POV or spread-sensitive Adaptive against one bounded parent. |
| Noise trader | Mix small aggressive instructions and passive limits with a reproducible stream. |
| Research agent | Use the default delivered depth imbalance or the validated, typed research graph. Recorded decisions include the signal, threshold and explanation. |
| Human participant | Submit, cancel and replace simulated orders in the same gateway, receiving separate delayed reports. |

Market samples include both venue top quotes and level-by-level displayed quantity. Each history row reports bid and ask depth, working continuous orders, distinct resting participants and queued scheduler tasks. Auction interest is inspectable separately. Venue feeds initially contain no continuous resting orders. The quote history preserves those empty samples.

## Sessions and clearing

Pre-open plain limit orders accumulate in separate venue auction books. At 22 simulated ms the opening cross ranks submitted limit prices by maximum executable quantity, minimum absolute signed imbalance, smallest distance to the current reference, and finally lower price. Better limit price wins allocation, then earlier arrival. Both sides execute at the selected uniform price. When no quantity crosses, the reported clearing price is null. Unexecuted auction residuals expire. A scheduled pre-open liquidity pair per venue follows the same reservation and admission checks as other auction participants. Continuous seed quotes arrive as separate messages after the cross. No auction residual implicitly becomes a continuous order.

In the interruption scenario, resting continuous orders are cancelled when the venue enters its collection period. Plain limit instructions can enter the reopening auction. The closing collection begins 18 ms before the configured horizon. Live continuous orders are cancelled and limits can enter the closing cross. Orders awaiting transit are checked against the actual phase upon arrival. At close, remaining orders terminate and pending reports drain. A configurable reference-centered band rejects arrivals outside the allowed price range. The supplied interruption is time scheduled; the model has no regulatory volatility-trigger calibration.

Nasdaq distinguishes its opening and closing facilities and publishes specialized imbalance information. Orbit's four-level tie-break and expire-all residual contract are original educational rules. ABIDES provided a primary reference for message-driven participants and latency modeling. No ABIDES source or exchange-certified auction logic is embedded. [Nasdaq crosses](https://www.nasdaqtrader.com/Trader.aspx?id=OpenClose) · [Byrd, Hybinette and Balch, 2019](https://arxiv.org/abs/1904.12066)

## Money, identity and execution

One monetary quantum equals USD 0.0001. Continuous prices use USD 0.01 ticks. Each participant starts with USD 100,000 and 140 shares at a USD 100 basis. Orders are long-only, with at most 300 shares per instruction and a 1,000-share position limit. The gateway reserves cash at the order collar/limit plus estimated fees or reserves shares at submission, across all venues, including in-transit orders. Both counterparties pay a venue fee per share, rounded up to the nearest cash quantum. The default three rates are 1, 2 and 3 bp. Each filled share releases its reservation. Cancellation, rejection and expiry release residual obligations. Holdings use integer average-cost accounting, flooring the proportionate basis released on a partial sale and releasing the full remaining basis on a final sale. Fees are separately reported. An account's marked equity is cash plus shares times its mark. Total cash conservation includes the fee treasury.

Participant-aware venue admission rejects the entire inbound instruction if **any** eligible own contra order exists at that venue, even behind another participant or within iceberg reserve. The preflight is intentionally conservative and prevents a partially executed instruction followed by a self-match. A FOK order undergoes the same check before C++ checks full executable size. Replace validates availability while crediting the old reservation and preserves the C++ venue's price-time replacement behavior. A crossed replacement leaves the original unchanged. Global IDs disambiguate ownership while every venue keeps a separate command sequence. Existing anonymous V2 engine calls retain the original matching contract. A dedicated 40-share human iceberg, displayed two shares at a time, executed all shares against other participants. Each of its 19 replenishment events links to the original maker order. [Original matching rules](../docs/MATCHING.md)

Five routers rank currently observed quotes by nominal price, fee-adjusted price, displayed size, latency or allocated displayed size across multiple venues. All institutional children are collared IOC limits. Gateway reservation caps outstanding children against parent remaining. The parent starts at 52 ms and ends 40 ms before session close. TWAP follows elapsed time; VWAP follows a fixed ten-bucket prior volume profile; POV uses volume already observed after the parent starts; adaptive advances its schedule when the observed spread is at most four ticks. Opportunities to submit occur at the participant's decision times. A scheduled algorithm can finish with a residual.

For a buy mandate, implementation shortfall in cash quanta is filled notional minus filled shares times arrival mark, plus fees and residual shares times the difference between deadline mark and arrival mark. The mark uses the actual consolidated inside midpoint with last-trade fallback. Venue VWAP uses all simulated executions over the parent interval. In the default run the 51 completed shares were allocated 16/29/6 to OFX/LUX/ARC. Five residual shares contributed USD 0.2250 opportunity cost. Total modeled shortfall was USD 3.3995. A real exchange has different liquidity, agents, fee conventions, clocks and trading constraints. The evidence describes this artificial market.

## Recovery, branching and performance

A full v1 checkpoint contains the heap and tie-break sequence, PRNG states, observed packet stores, pending reports, price/reference path, account balances and reservations, per-venue accepted command history, participant views, decision histories, causal events, configuration and external input history. A stable sorted-key serialization has an inexpensive two-lane 32-bit fingerprint for interactive comparison. The headless runner adds a SHA-256 digest. Neither fingerprint authenticates an external sender. Restore structurally bounds input, recreates three fresh matchers, replays the seed plus audited external operations to the saved scheduler position, and compares the entire canonical state. This costs linear replay of this bounded day plus state serialization. A forged state with a recomputed superficial fingerprint still fails full replay. The worker swaps a restored session only after verification. Branches own separate matcher instances, heap and ledger. Ancestry records the source step, time and changed configuration.

With seed 1579, the preserved Linux/macOS-compatible native CLI interface processed 190 commands from the three venue tapes on the recorded macOS host. Every native frame matched WASM field for field. Two fresh schedulers consumed the independently generated native frames and reproduced the full WASM logical SHA-256. This fixed-tape parity test covers the observed sequence. The scheduler runs in JavaScript in both environments. [Verification](kernel-verification.json)

The benchmark ran one warm-up for each batch size followed by five measured repetitions with alternating order. Changing batch size changed the frequency of structured-cloned view creation. Every batch reproduced the same complete logical state. Median duration was approximately 371.8 ms for batches of one scheduler task, 14.0 ms for 32, and 3.67 ms for 256 on the Apple M5 run. For batches of one, individual timings extended from 363.7 to 379.9 ms. These are complete in-process day timings after matcher creation. They exclude renderer work, network transport and durable storage. Snapshot and restore costs are measured separately in the raw results. [Every trial and environment](kernel-benchmark.json) · [Benchmark code](kernel-bench.mjs)

## Exercises and interpretation

The [kernel exercises](KERNEL_EXERCISES.md) cover scheduler ordering, quote formation, reservations, auctions, a TWAP schedule, replay and a paired experiment. The [worked checks](KERNEL_SOLUTIONS.md) give independent reference results. Medhansh Verma supplied the project direction and requirements. Codex implemented the kernel and ran the experiments. The exercises have no recorded individual submissions.
