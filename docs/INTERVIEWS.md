# Interview preparation

## Market Dynamics Edition

1. Trace both dependencies of a fill and explain the difference between execution time and participant observation time. [Worked trace](../orbit/ANATOMY_OF_AN_EVENT.md)
2. Show how an iceberg and simultaneous venue orders affect self-match admission and reservations. [Kernel exercises](../orbit/KERNEL_EXERCISES.md)
3. Defend the price tie-break from a small exhaustive auction example. [Auction oracle](../orbit/OPENING_CROSS.md)
4. Explain why lower shortfall or similar quote persistence can still be discouraging. [Execution study](../orbit/research/EXECUTION.md) · [Realism](../orbit/research/REALISM.md)
5. Draw the durability boundary at a lost acknowledgment. [Recovery report](../protocols/CHECKPOINTS.md)
6. Contrast a correct numerical adapter with an incorrect but genuine model citation. [Evaluation](../orbit/ANALYST.md)

Start each practice answer with the mechanism. Draw a concrete example, identify the invariant, name an executed check and explain the limit of the evidence. The prompts below increase in difficulty within each role. They are technical rehearsals for Medhansh; the [case study](CASE_STUDY.md) records ownership and experiment provenance.

## Quantitative developer

1. **Explain a market sweep.** A buy visits the lowest ask, consumes makers in FIFO order, then visits the next price until its quantity runs out. Each price comes from the resting order. Two makers at one price can generate distinct executions.
2. **How do you guarantee a failed FOK has no fills?** Validate the instruction, sum eligible opposing remaining quantities including reserve according to this venue's contract, and admit the taker only when sufficient quantity exists. Price eligibility must be identical in preflight and execution.
3. **How could an apparent optimization change the market?** Replenishing an iceberg in place grants priority over participants that already joined the level. A run could get faster by avoiding the unlink/append operation while producing wrong maker ordering. Compare all events and final quantities with independently implemented ranking. [Contract](MATCHING.md) · [Oracle](../engine/reference.hpp) · [Tests](../tests/contract.cpp)

## Quantitative researcher

1. **What is the evaluated forecast?** The first FI study uses changes in ten levels of quote fields to predict the identifiable sign of the change in the next midpoint. It conditions on transitions where bid and ask directions permit that inference after independent scaling.
2. **Why report the training-prior baseline?** Stationarity is frequent in this test period. All four argmax predictors gave the same macro F1 on the retained day-two observations. Variation in Brier loss shows that the probabilities still differ.
3. **How would you test a claimed improvement?** Preregister a horizon, target, treatment of ambiguous moves and set of features. Fit on old days, purge labels overlapping the boundary, then evaluate untouched subsequent days. Summarize paired differences by trading day and account for serial dependence. One exploratory test day cannot identify general performance across sessions. [FI study](../quant/fi_study.py) · [Findings](../quant/RESEARCH.md)

## Software engineer

1. **Where does an order identity live?** The native book retains an admission record for each accepted order and an ID-to-slot map. Terminal orders retain identities through the bounded session.
2. **Why distinguish command IDs?** Retrying an accepted instruction after a lost response should recover the original disposition without executing again. A reused command ID with a changed payload is a conflict. The same logical order can receive further cancel or replace commands with new command IDs.
3. **What makes an oracle independent?** It shares command types and the contract, but implements eligibility, price/time selection and outcomes with a separate algorithm. Price or timing bugs in the common contract can still affect all implementations, so add hand-derived cases and invariants. [Matching implementation](../engine/book.hpp) · [Independent matcher](../engine/reference.hpp) · [Differential run](../tests/differential.cpp)

## Backend engineer

1. **Where are user workspaces stored?** Public guests use the browser to save their bounded experiment state. Private authenticated items belong to a user in the database. Resource IDs identify rows and carry no access authority.
2. **Which reads and writes need ownership filters?** Every collection and detail operation, including export, lookup by primary key, edit, delete, preview and confirmation. Test account B using an item created by account A for each verb. Server-side code must obtain the owner from the authenticated session.
3. **How do you handle an ambiguous broker response?** Persist the user-reviewed payload and stable client ID, record the attempt, then reconcile against that ID and compare all returned instrument, side, quantity and price fields. Treat mismatches or missing confirmation as unresolved. Repeating the submission under a new ID can create a second economic obligation. [Private views](../institution/lab/views.py) · [Models](../institution/lab/models.py) · [Reconciliation](../institution/broker/alpaca.py)

## Systems engineer

1. **Why can an integer slot survive growth?** Its position is stable in an append-only vector. Reallocation invalidates references into the old allocation. Index lookup resolves the current address.
2. **What operation dominates a deep queue?** It depends on the workload. FIFO unlinking can be constant once a position is known. Position lookup, level-tree work, receipt creation, event emission and the allocator can dominate end-to-end time. Inspect the actual benchmark's timing boundary.
3. **What can you conclude from the Apple M5 results?** The slot-based index had a higher five-run median in the recorded million-command cancellation configuration. Some paired trials for other workloads favored the list. Profiling with hardware counters and a second host would help distinguish allocator effects, instruction cost and cache misses. Timing alone cannot attribute causality to cache locality. [Layouts](../engine/pool.hpp) · [Benchmark](../tests/benchmark.cpp) · [Measurements](../public/data/benchmark.json)

## Infrastructure engineer

1. **What does the local cluster acknowledge?** One symbol-specific command and its native outcome after the generation check and SQLite commit. The consumer can lag behind.
2. **How is a still-running old writer fenced?** The coordinator advances the stored generation. Each writer checks the generation within the transaction that would append its next result. A former leader can remain alive and still lose the right to commit.
3. **Where is the durability boundary?** The test covers process death on either side of commit, gateway interruption, lag, stale writers and a corrupted derived snapshot. The source and asynchronous replica share one host. Multi-host failover would require a different persistence topology, quorum and partition contract plus independent fault experiments. [Shard processes](../institution/cluster/lab.py) · [Recorded checks](../public/data/institution.json)

## Machine-learning engineer

1. **Why distinguish feature scaling and target construction?** A scaler fitted after a temporal split can leak future distribution information. An ambiguously aligned supplied label can instead make a present-state classifier look predictive. Each failure needs its own test.
2. **How do you compare a temporal network with a static model?** Supply a well-defined lookback, consistent loss and eligible test period. Report differences in input history and compute budget. In the synthetic experiment the models receive differing histories and recover a mechanism encoded by the generator.
3. **How would you investigate apparently high accuracy?** Test a majority predictor, check available class weights and confusion counts, shift or independently derive labels, and inspect timestamp boundaries. The exploratory FI audit prompted a target change after examining an initial diagnostic. Keep that decision in the report and seek a new untouched holdout. [Target audit](../quant/fi_study.py) · [Synthetic learners](../quant/studies.py) · [Evidence](../public/quant/fi-study.json)

## FinTech engineer

1. **How does the ledger value a holding?** Mark shares at the chosen benchmark price, add cash, and reconcile with initial cash, realized gain, unrealized gain and fees. Preserve consistent currency units. Partial sells allocate cost basis proportionally.
2. **How would you cross-check an option price?** Test expiry and deterministic carry, discounted bounds, parity and finite-difference Greeks. Compare against an independently generated QuantLib price and study CRR convergence. Use pair-mean sampling errors for antithetic Monte Carlo.
3. **Which boundaries separate a demo from brokerage?** The public program runs synthetic fills and holds no private broker credentials. The private fake broker, credentialed paper operator and manually gated live-capable code have separate paths. A local mocked contract test verifies its own request/response rules; only an authorized broker response could establish real connectivity. [Ledger](../public/quant/portfolio.mjs) · [Pricing validation](../quant/verify.mjs) · [Private entry points](../institution/live_operator.py)

## Full-stack engineer

1. **Which component executes the match?** A Web Worker drives a WebAssembly instance compiled from the native C++ source. The renderer receives book and event data from it.
2. **How would you test a compact order visualization?** Link each visible order to its ID, displayed size and priority in an engine snapshot. Compare the aggregate view with the accessible depth table, test keyboard interaction and reduced motion, and verify that an inspector traces actual event IDs.
3. **What breaks at a language or persistence boundary?** JS Number loses some 64-bit IDs. The ABI uses BigInt and decimal strings for transport. A snapshot of visible levels alone omits retry dispositions, terminal IDs and priority state. Run a native/WASM fixture with an ID above 2⁵³ and repeat it after reset. [Worker](../public/worker.js) · [ABI](../public/engine-api.js) · [Parity fixture](../tests/parity.mjs)

## Three questions to ask yourself before claiming the work

- Can you reproduce the smallest input and walk through the result on paper?
- Can you say which artifact is measured, which assumption is synthetic and which result still depends on outside access?
- Can you point to a change that you personally implemented or tested and describe how you verified it?

The project specification and product direction are Medhansh's. The repository's initial software and recorded experiments were produced with Codex assistance. Describe independent contributions using your own dated work and measurements.

## Version 0.2 follow-ups

- A client retries an old cancel after its storage slot has been reused. Which identities must survive? Explain the live ID map, independent receipt window and monotone command watermark. Name the exact response once a receipt has expired.
- The new matcher is slower under the same reset policy but faster in a long session. Which experiment supports each claim? Separate warm-up, repopulation, matcher submission, allocation counting and durable acknowledgments.
- A balanced classifier has positive directional recall. What would convince you it can be traded? Identify directional precision, the test-day population, missing instrument boundaries, spreads, queue position and market impact before proposing a prospective study.
- An acknowledgment is durable yet delivered to the wrong caller. Which identifier distinguishes an IPC attempt from a durable order? Reproduce the tagged fault and explain where fencing alone falls short.

[Native comparison](CONTINUOUS.md) · [Forecast study](../quant/v02/REPORT.md) · [Acknowledgment experiment](../institution/evidence/RELIABILITY_V2.md)
