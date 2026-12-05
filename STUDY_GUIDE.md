# Learning OrderFlow from the inside

## Orbit learning sequence

Start with the [scheduler, agent, auction and ledger assignments](orbit/KERNEL_EXERCISES.md), then the [wire, recovery and profiling laboratory](protocols/CURRICULUM.md). Continue with [six quantitative labs](orbit/research/CURRICULUM.md) and [the browser, renderer and reproducibility exercises](docs/ORBIT_STUDIO.md). Each track links a separate solution set. The exercises are an invitation for independent implementation.

Medhansh, start with one trade you can predict by hand. Follow its data from the ticket to the maker, the ledger and the screen. Then study which claims survive a replay, a holdout day or a process failure. Each chapter ends with something you can build in a scratch directory. The checkpoints below are exercises, with completion left for you to record.

Use the [matching contract](docs/MATCHING.md), [historical feed study](history/README.md), [quantitative studies](quant/RESEARCH.md) and [acceptance matrix](ACCEPTANCE.md) while tracing the code. Try each exercise before opening the [separate solutions](docs/SOLUTIONS.md). The [interview guide](docs/INTERVIEWS.md) uses the same examples.

## 1. Own the lifetime of a resting order

```text
Book owns vector<Order>       Book owns price index
          slot 12  ◄───────── FIFO entry containing integer 12
          slot 13             order ID dictionary → slot 13
```

A resting order outlives the submitting stack frame. The C++ book owns admitted records in a vector. An integer slot remains meaningful across buffer growth because admission appends records and preserves indices. A raw pointer or reference to a vector element can become invalid after reallocation. Read the placement of `orders.push_back` in `Book::handle` and find where the code first takes the incoming reference. During matching, the index can grow while the order vector stays at its current size. [Order storage](engine/book.hpp)

RAII ties a resource's lifetime to an object. The WASM wrapper owns the book with `unique_ptr`. Replacing it destroys the old instance and its dependent storage. A borrowed pointer returned by `buffer.c_str()` is valid only while that buffer remains stable. The JS boundary copies and decodes it during the same call. A moved string or vector transfers ownership according to its type's move operations. The object moved from still needs a valid lifetime. Copying the default baseline book is a particularly instructive risk because cached list iterators refer to the original list nodes. [Wrapper](engine/wasm.cpp) · [JS boundary](public/engine-api.js)

**Walkthrough.** Trace a limit of 10 shares at integer price 10000. Convert its fill notional to dollars only at the presentation boundary. At the maximum allowed price and quantity, a single fill's scaled notional is 100,000,000 × 1,000,000 = 100,000,000,000,000. Widen an operand before multiplication in C++. Widening the already-overflowed product cannot repair it. Template parameter `Index` lets two concrete index layouts share one matching contract. Contiguous record fields benefit sequential scans, while node allocation adds pointer chasing and allocator work. [Types](engine/types.hpp) · [Index layouts](engine/pool.hpp)

**Debug and build.** Make a small program that retains a pointer across vector growth, then rewrite it using slot lookups. Compare sanitizer output and explain which references you can prove valid. Implement the **cancellation benchmark in assignment 5** and profile your own build. Separate total wall time, clock sampling and matching operations. A profiler's flame graph describes the measured workload.

**Interview check.** Why keep a slot instead of an `Order*` in the index? The ID-to-slot mapping survives reallocation, and the owning vector resolves the element on demand. Erasing from the middle or reusing terminal slots would require a new lifetime contract.

## 2. Choose a structure for the queue rule

```text
Ask price tree                 FIFO queues
100.01 ──────────────────────▶ A(8) → B(12)
100.02 ──────────────────────▶ C(3)
ID → slot → list iterator      or slot → {previous slot, next slot}
```

A balanced search tree orders occupied prices. FIFO decides priority within one price. In the baseline, a hash lookup maps an ID to its admission slot, and the slot leads to a list iterator. In the alternative index, prev/next integers and level head/tail slots encode an intrusive queue. Removing a middle order updates two neighbours. Removing the final order erases the price level. The tree remains sparse across a wide price range. An array indexed by ticks trades direct lookup for a potentially large price span. [Baseline](engine/book.hpp) · [Slot links](engine/pool.hpp)

With L occupied price levels, finding or inserting a level can cost O(log L). Hash lookup is average O(1), with O(N) worst-case behavior. Best price comes from an end of the ordered map. Once a queue position is known, unlinking is constant work apart from finding or erasing its level. A sweep producing F executions across multiple levels still has to visit each fill. The FOK preflight currently scans admitted records, including terminal ones. Counts of new allocations and price levels matter alongside big-O bounds.

**Walkthrough.** Trace the head, middle and tail cancellations for three orders at 100.01. Compare the same sequence with the oracle's full-vector scan. The oracle chooses the best opposing price and earliest priority over eligible orders; agreement between two indexes sharing matching logic would give weaker evidence. [Oracle](engine/reference.hpp) · [Differential harness](tests/differential.cpp)

**Debug and build.** Draw links after removing the middle order and appending an iceberg refill. Run a random seed with an intentionally changed price comparison in your scratch implementation and isolate the earliest divergent command. Complete **assignment 1**, then compare acceptance, fills, remaining quantities and price-time ordering. Checking the final aggregate alone can hide a FIFO defect.

**Interview check.** What is the cancellation advantage of the slot index? It removes a list node allocation per resting entry. Both designs must locate the price level; measurements determine which layout wins for a particular trace.

## 3. Follow the price paid by the taker

```text
Ask queue before     Buy market order      Fills at maker prices
$1.00 × 5 early   ┐
$1.00 × 4 late    ├──── 7 shares ───────▶ 5 early, 2 late
$1.01 × 8         ┘                        2 late remain at $1.00
```

A limit order bounds its worst execution price. A market order immediately attempts to take available liquidity. Unfilled market quantity expires in this simulator. A resting partial fill preserves queue priority; increasing its quantity or changing price sends it to the back at the new priority. For an iceberg, depleting the displayed amount moves its next slice to the tail. Order DNA builds a lifecycle from structured event IDs and maker references. [Matching semantics](docs/MATCHING.md) · [Floor and inspector](public/exchange.js)

If best bid is 0.99 and best ask is 1.00, the quoted spread is 0.01 and the midpoint is 0.995. A buy of 12 shares using the example levels pays 9 × 1.00 + 3 × 1.01 = 12.03. Its average execution price is 1.0025. Relative to the starting best ask it incurs 0.0025 dollars per share of depth slippage. Relative to the arrival midpoint its execution cost is 12 × (1.0025 − 0.995) = 0.09 dollars. Name the benchmark when quoting a cost.

**Walkthrough.** In the replay module, inspect a Nasdaq E versus C execution. C can trade at a price distinct from the displayed price. The size decrement belongs to the referenced resting order. A P print describes non-displayed liquidity. In the LOBSTER adapter, an event joins its *post-event* snapshot. Levels newly exposed at the edge can have unknown previous quantities. [ITCH decoder](history/itch.cpp) · [Pair and compare](history/lobster.py)

**Debug and build.** Construct two synthetic snapshots with a new best ask that pushes the old last ask outside a ten-level window. Write a comparison that checks only prices visible in both intervals. Explain how interpreting all absent prices as zero creates a false mismatch.

**Interview check.** Does a market fork determine what a real exchange would have done? It measures a counterfactual under the selected execution rules and assumed synthetic queue ordering. Later liquidity and the actual priority of an aggregated historical snapshot are unknown.

## 4. Read probabilities before selecting a classifier

```text
Observed state X → estimate probability vector p → verify on later Y
                                                  ├─ calibration by probability bin
                                                  └─ error by class and horizon
```

For classes down, flat and up, a probability vector approximates the conditional distribution P(Y=k | X). Probabilities sum to one. For a return taking values −1, 0, +1 with probabilities 0.2, 0.5, 0.3, its conditional mean is 0.1 and its variance is (0.2 + 0.3) − 0.1² = 0.49. An accurate estimate of the conditional mean can coexist with large uncertainty on a single observation. Linear regression estimates a conditional mean under its chosen specification. Logistic regression maps linear scores to probabilities.

For a multi-class forecast, Brier loss sums (pₖ − 1[Y=k])² over classes, then averages over observations. A calibrated 70% forecast is followed by its specified outcome roughly 70% of the time among comparable cases. Macro F1 averages class F1 values, so a common stationary class cannot entirely overwhelm directional failures. [Classifier evaluation](quant/fi_study.py) · [Recorded probabilities and confusion matrices](public/quant/fi-study.json)

**Walkthrough.** Compare the training-prior classifier with the random forest in the first FI fold. They have the same decision-level macro F1. The forest changes probabilities and its Brier loss. Find the relevant test counts and confusion matrices before explaining an accuracy change. [Study](quant/RESEARCH.md)

**Debug and build.** Partition a later holdout into contiguous time blocks. Bootstrap entire blocks and report the distribution of the **paired** difference in Brier loss. State a null hypothesis, a fixed block-length choice and how many independent market days you actually observed. Do not give a one-day experiment a multi-day confidence interval. A random shuffle of overlapping labels leaks dependence across samples.

**Interview check.** Does a lower Brier score prove a profitable strategy? It indicates a smaller squared probability error on the measured labels. Profit also depends on payoffs, tradability, timing, costs and inventory.

## 5. Put a clock on every feature and fill

```text
Feature history ends at i ─── decision ─── delayed fill at i+1
Train labels end ── purge/lookback boundary ── evaluation features ── outcomes
```

A return over two available observations is log(Pₜ/Pₜ₋₁). A volatility target based on the next five squared returns depends on a whole forward interval. Fit transformations and models only on information available at the simulated decision time. Purge overlapping target and input windows. Indicative fix dates may precede publication. The H.10 experiment assumes a fourteen-calendar-day publication lag and drops missing observations. It records this assumption as part of the protocol. [Daily and synthetic experiments](quant/studies.py)

**Walkthrough.** Read the FI study's target construction. The sign of a positive affine-scaled feature change is preserved. When the best ask rises and the best bid falls, normalized directions alone cannot determine the sign of the raw midpoint change. The study omits those conflicting test transitions and reports their count. Eligibility based on a future outcome changes the population being scored. Examine the reported-label alignment diagnostic before presenting this as an exploratory study. [Target builder](quant/fi_study.py) · [Study record](quant/RESEARCH.md)

Backtesting needs a second clock for executions. In `backtest`, trace the signal, waiting order, eventual fill and mark-to-market equity. Buy at the modeled offer, pay slippage and commission, and cap fill size. On the same fills the exact identity is equity − initial cash = realized P&L + unrealized P&L − accumulated fees. Score a forecast and value a portfolio separately. [Accounting and risk](public/quant/portfolio.mjs)

**Debug and build.** Complete **assignment 3**, then add a two-observation horizon and purge the split explicitly. As a separate experiment, move a signal's fill from the following observation to the same observation. Report the changed return and the newly introduced timing assumption. A lower loss on a target selected after examining the holdout requires a fresh untouched period before confirmation.

**Interview check.** Why compare a learner to a majority class or random walk? They show what can be explained by class imbalance or persistence, using the same horizon and eligible test rows. Accuracy alone leaves that contribution hidden.

## 6. Price a contingent claim three ways

```text
European payoff max(S_T − K, 0)
   ├── analytical discounted expectation → BSM
   ├── recombining up/down lattice       → CRR rollback
   └── discounted simulated payoffs     → Monte Carlo mean and standard error
```

For spot S, strike K, expiry T in years, continuously compounded rate r, yield q and volatility σ, the European call is S e^(−qT) Φ(d₁) − K e^(−rT) Φ(d₂), where d₁ = [log(S/K)+(r−q+σ²/2)T]/(σ√T) and d₂ = d₁−σ√T. A long call settles to max(S−K,0) at expiry. A short call reverses the exposure. Put–call parity gives C − P = S e^(−qT) − K e^(−rT). At zero volatility, discount the deterministic terminal payoff. Handle expiry before dividing by √T. [Pricing library](public/quant/pricing.mjs)

Delta and gamma are first and second derivatives with respect to spot. Vega, theta and rho measure volatility, time and rate sensitivity. The library's vega and rho use an absolute parameter change of 1. Multiply by 0.01 for one percentage point. In a CRR tree, u=e^(σ√Δt), d=1/u and p=[e^((r−q)Δt)−d]/(u−d). Discount the probability-weighted child values. For an American option compare continuation with immediate exercise at each node. An implied-volatility solver brackets the monotone European price and checks discounted price bounds first.

Monte Carlo generates terminal paths under the pricing assumptions. The standard error of a mean from independent samples scales as 1/√n. Count each antithetic **pair mean** once when computing uncertainty. Futures in the laboratory use the idealized carry relation F=S e^((r−q)T). Historical VaR uses a sample loss quantile; expected shortfall averages the tail. Annualized volatility depends on the assumed periods per year. The 252-day factor suits daily return studies and requires a different clock for event data. [Pricing checks](quant/verify.mjs) · [Risk implementation](public/quant/portfolio.mjs)

**Debug and build.** Complete **assignment 2**. Independently check put–call parity, expiry, zero volatility, centered-difference delta and a QuantLib fixture. Then raise the tree step count from 16 to 256. Compare convergence error with Monte Carlo's sampling interval. A model assumption can dominate either numerical error.

**Interview check.** Why can an option quote have no finite implied volatility? It may violate arbitrage bounds or approach the upper price limit only as volatility tends to infinity. A bounded numerical bracket also sets a practical solver domain.

## 7. Decide what an acknowledgment promises

```text
per-symbol router → native shard → fenced SQLite transaction → acknowledgment
                                      │
                                      └── committed log → asynchronous replica
```

A logical command needs a stable client identity, an ordered position within a symbol and a durable result. A timeout leaves the outcome ambiguous. In the recorded cluster, one transaction checks the writer generation, persists the command and native response, and advances the hash chain. Sequence numbers are per symbol. A promoted writer increments the generation. A stale process checks it inside the transaction that writes. The async replica may be behind when a client receives an acknowledgment. [Shard, replay and gateway](institution/cluster/lab.py)

**Walkthrough.** Follow command 19 in the failure recording. It commits and the process exits before returning its response. Reconnect with the same symbol, client ID and fields. The durable history can return the existing outcome. A conflicting payload under the same identity is refused. A restart verifies the hash chain and repeats the native command sequence. A derived snapshot of current open orders omits terminal IDs and receipts. [Measured failure recording](public/data/institution.json)

**Debug and build.** Complete **assignment 4**. Separately write a paper trace for a gap in a replica cursor. Distinguish the highest committed sequence, highest applied sequence and highest acknowledged client result. Compute lag by subtracting the first two in that order. Reordering events or checking the writer generation outside the committing transaction can invalidate a recovery proof.

**Interview check.** What fails if the whole host disappears? Both file-backed databases share the host. The recorded process crashes, rollbacks and promotion test a narrower failure model than multi-machine durability or consensus.

## 8. Prove the screen tells the same story as the engine

```text
Guest ticket → Worker → C++/WASM → structured receipt → Order DNA
Private login → session + CSRF → owner-scoped view → PostgreSQL
Analyst question → permitted evidence lookup → cited record
```

The browser sends typed command fields to a Worker so matching can run away from the UI thread. IDs cross the WASM i64 boundary as BigInt. The worker emits structured events, and the page renders each real order or aggregate. A command series in a versioned guest workspace can be replayed into a new book. In the private application a login proves identity; every resource lookup must also constrain ownership. CSRF protection, strong password handling, and owner-scoped queries guard different boundaries. [JS/WASM ABI](public/engine-api.js) · [Worker](public/worker.js) · [Private views](institution/lab/views.py)

**Walkthrough.** Trace order ID 9007199254740993 in the parity fixture. It exceeds the largest consecutive integer representable by a JS Number. Observe the decimal string at transport, BigInt at call time, and string again in structured output. Now follow a workspace lookup by two different signed-in accounts. Knowing its primary key should grant no access to another owner's item. [Parity fixture](tests/parity.mjs) · [Private service tests](institution/lab/tests.py)

**Debug and build.** Implement a new *read-only* aggregate of displayed shares by price in a scratch UI. Derive every row from a real book snapshot. Verify one snapshot with a resting iceberg; summing remaining quantity would expose hidden reserve. Give each interactive chart a keyboard path and a tabular alternative. For a private extension, write a regression test with two accounts before adding a route. Analyst responses should reference allowed evidence IDs; a model's text cannot authorize a trade. [Displayed-depth aggregation](public/session.js) · [Analyst permissions](institution/lab/analyst.py)

**Interview check.** What happens when several tickets are submitted in quick succession? Follow the session's serialized request chain and ID assignment. A UI animation must consume engine receipts in the same order, or a visually plausible lifecycle may disagree with the actual book.

## Independent assignment checklist

| Assignment | Deliverable | Passing observation |
|---|---|---|
| 1. Tiny matcher | An independent limit/market matcher using integer cents and a flat list | Older maker fills first at its price, a partial maker remains, market excess expires, duplicate admitted ID fails |
| 2. European option | A BSM function with continuous yield | Benchmark call ≈ 10.45058, parity within 10⁻⁸ for a high-precision CDF, limit cases pass |
| 3. Forecasting baseline | A train-only category-frequency classifier with a purged split | Every training label's endpoint precedes the split, identical past data yield identical forecasts, minority recall is visible |
| 4. Deterministic replay | A journal with ordered commands, retry receipts and a versioned, checked prefix | Twice-applied log yields identical state, retry has no added effect, conflicting payload and damaged snapshot fail |
| 5. Cancellation benchmark | A reproducible driver with mirrored workloads and event counters | Identical accepted command/fill/cancel counts in both versions; five raw trials per configuration; report an explicit timing boundary |

For a personal walkthrough, pick a failed invariant, predict the expected state on paper and fix your own implementation. Keep your independent changes, commands and results in a separate learning log. Nothing in this guide certifies completion of the exercises.

## V0.2 laboratory sequence

1. **Follow a slot through reuse.** Build the stream executable. Run a two-slot book, add two asks, cancel the first, and admit a new ID. Draw the per-price head and tail, ID map, free stack, receipt FIFO and terminal archive after each instruction. Demonstrate that retrying the original cancellation cannot remove the new occupant. Extend the C++ regression to cover an iceberg in the reused slot. [Ownership contract](docs/CONTINUOUS.md) · [Tests](tests/stream.cpp)
2. **Explain the benchmark denominator.** Reproduce the twenty native trials. Compute wall throughput, throughput excluding repopulation, and the median of the five p99 values. Explain why that median differs from a pooled p99 and why allocated bytes differ from resident memory. Independently add a sweep workload and report the counterparty and volume invariants before timing it. [Driver](perf/continuous.cpp)
3. **Mark what a snapshot can prove.** Derive visible depth from five hand-written add, cancel, replace and fill messages. Move a level across the ten-level visibility boundary and identify the first transition whose previous quantity is unknown. Compare your rule with the LOBSTER check. [Historical methods and worked examples](history/V02.md)
4. **Audit a forecast decision.** Rebuild a confusion matrix from the four frozen evaluation days. Compute classwise precision, recall and equal-weight macro F1. Compare the balanced forest with the majority and persistence baselines. Explain how excluding conflicting future quote moves selects the evaluated population. Design a new protocol that commits to how those observations are scored before examining another period. [Study](quant/v02/REPORT.md)
5. **Measure numerical uncertainty.** For the 490 one-fix calibration errors, derive which order statistic produces a nominal 90% band. Verify the 2023 empirical coverage from 231 successes in 247 observations. Reprice the reference European call at spot plus and minus one cent, estimate central-difference delta and compare with the analytical Greek. Discuss why neither interval coverage nor agreement on a Greek implies an executable profit. [Intervals](public/quant/fx-intervals-v02.json) · [Pricing tests](quant/verify.mjs)
6. **Separate commit from delivery.** Draw the loss of a reply after commit and the death of a worker during recovery. Implement a client that retries with the original command ID and a new transport ID. Show which stored evidence decides whether an order exists. Then inject divergent wallet balances with a conserved total and write an invariant that detects the error. [Recovery exercises](institution/STUDY.md) · [Executed failures](institution/evidence/RELIABILITY_V2.md)
