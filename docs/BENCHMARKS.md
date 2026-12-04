# Measuring the matching engine

The question is whether replacing independent list nodes with contiguous slot-indexed links changes the cost of a FIFO queue under the same rules. Before timing, the two implementations passed the differential suite against the independent linear oracle. The benchmark uses C++ `steady_clock` and pre-generated command batches. Its small, inspectable harness exports per-run counts and permits the same logical command generator to be compiled to WASM without a framework dependency.

## Principal native study

- Apple M5, arm64, Darwin 27.2.0, Apple clang 21.0.0. One application thread. Build flags were `-std=c++20 -O2 -Wall -Wextra`. The recorded source commit is in the results.
- Six workloads, two engines and 10,000, 100,000 or 1,000,000 commands per timing. Each trial repeats a 1,000-command tape in fresh, independent books. The run size measures sustained repeated sessions. Resident book size is much smaller than total commands.
- Warm each engine/configuration on 10,000 commands with seed zero. Use five measured paired seeds 41–45 and alternate which engine runs first. Prices, IDs and commands match within each pair. Streams target deep queues, crossing market buys and sells, cancellations, amendments, sparse levels and mixed TIF.
- Throughput includes submission, validation, receipts, vector/event allocations, per-command clock sampling and event counting. Book construction and destruction are outside each timed block. JSON encoding, parsing, I/O, replication, durability, browser rendering and network are excluded.
- Percentiles use order statistics of clock samples. Adjacent values can tie at the host clock resolution. Run-level aggregates use the median across five trials. The raw records include elapsed seconds, commands/s, executions/s, accepted count, fill count and latency p50/p95/p99. No universal latency or throughput guarantee follows.

| Million-command workload | List nodes, M commands/s | Intrusive links, M commands/s |
|---|---:|---:|
| Deep queue | 10.75 | 11.61 |
| Aggressive | 8.60 | 9.33 |
| Cancellation | 11.40 | 12.89 |
| Amendment | 7.74 | 9.60 |
| Sparse | 9.39 | 10.31 |
| Mixed | 8.49 | 8.73 |

[Explore the measurements](https://medhanshxverma.github.io/orderflow/#engine) · [Raw trials](../public/data/benchmark.json) · [Harness](../tests/benchmark.cpp) · [Runner](../scripts/bench.py)

## Native and WebAssembly

A separate fixed-seed crossing workload calls the same C++ trial routine for 100 independent 1,000-command books. Both runtimes generated 92,277 executions in each run. The runtime study includes generating commands, matching and creating events. Native uses Apple clang optimization level 2. WASM uses WASI SDK 34 at size optimization, executed under Node/V8 on the same host. One warm-up and five measured repetitions were taken per configuration. Compiler and runtime are both changing, so this experiment does not isolate the cost of the WASM instruction format.

| Configuration | Median milliseconds per 100,000 commands |
|---|---:|
| Native list | 12.528 |
| Native intrusive | 13.066 |
| Node WASM list | 23.388 |
| Node WASM intrusive | 18.693 |

The intrusive queue was slower in the native fixed-stream trial despite improving the principal million-command configurations. The two harnesses exercise different mixes and include different measurement overhead. Controlled hardware counters would be needed to attribute a cause. Visitors can run the same trial in their browser under Market Laboratory.

```sh
make benchmark
make runtime-bench
```

[Runtime trials](../public/data/runtimes.json) · [Shared kernel](../engine/trials.hpp)


[Version 0.2 continuous processing study](CONTINUOUS.md) adds twenty tagged-baseline comparisons at 512 and 8,192 resting orders. Its throughput includes repeated-session rebuilds where specified, and its p99 measures individual submits. Compare like workloads within the new table. The earlier tables retain their original timing boundaries.
