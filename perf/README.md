# What costs more than a match?

Encoding the complete displayed book after every command took more time than selecting a maker in the measured native burst experiment. In the 2,000-command configuration, the sparse index processed a median **9.24 million commands/s** in memory. Adding JSON receipts and a full visible book per command reduced the median to **264,339 commands/s**. Emitting every receipt and the complete book only at the final checkpoint of each 1,000-command session yielded **1.74 million commands/s**. The last contract transfers less information to clients and requires them to maintain intermediate state from events.

## Method

The compiled engine is the repository's C++20 `Book<Index>`. Its existing sparse `PoolIndex` uses price maps and slot-linked FIFO queues. The experimental dense index uses two 4,096-entry price arrays with linked head/tail positions. It caches the best occupied tick and scans for the next occupied tick when the best level empties. The measured fixtures cover only valid prices inside its declared 4,096-cent range. The dense index is a bounded research alternative, unsuitable as a drop-in index over the entire simulator's price domain.

The runner generated three families of synthetic traces. Each contains 1,000 instructions. A fresh empty book serves each repetition, with all session limits enforced. A 10-million-command trial runs 10,000 of these sessions. Each measured seed repeats its own trace; the traces are reproducible workloads rather than a full trading day. Each burst cycle groups 40 new offers, 20 market buys, 20 new bids, 10 market sells and 10 cancellation attempts on earlier offers. A referenced order may already have filled. The wide variant draws quotes from 128 distances separated by 13 ticks on each side. The narrow burst uses eight distances. The cancellation wave queues 500 orders at one ask price and then cancels all 500 in shuffled order, producing zero executions.

Single-symbol and eight-symbol groups execute on **one thread**. The eight independent books receive identical commands in round-robin order. No prices cross symbol boundaries. This comparison measures the working-set and dispatch cost of multiple active books, without parallel speedup. [Workload generator and measurement loop](benchmark.cpp) · [Dense alternative](dense.hpp) · [Production sparse index](../engine/pool.hpp)

Five paired seeds, 71–75, were measured per configuration. Configuration order reverses on alternate seeds. Each timed executable runs one untimed group first. A group comprises 1,000 commands per active symbol. The elapsed interval includes book construction and teardown, matching, receipt/event creation, outcome checksums and the selected input/output treatment. The timing loop takes two steady-clock readings per group and a pair around the entire trial. It does not timestamp individual instructions. Group mean latency percentiles are the distribution of per-command **averages across groups**. See the original benchmark for individual-command timing. Durability, IPC, network transit, screen painting and broker APIs are outside this measurement.

All times were recorded on one Apple M5, Darwin 27.2.0 arm64 with Apple clang 21.0.0, `-std=c++20 -O2 -Wall -Wextra -pedantic`. Runtimes, flags, source SHA-256 digests, outcome counts, peak RSS and every seed are in the [measurement file](measurements.json). The measurements identify the compiled working tree by file content. The original [list-versus-pool study](../public/data/benchmark.json) separately records its commit. Ordinary host background activity, clock overhead and CPU frequency were not controlled. Min–max whiskers describe the measured trials and are not confidence intervals.

## Matching, memory and price lookup

![Grouped throughput by index and single-threaded symbol count, with five-seed ranges](figures/matching.png)

Each throughput below is the median of five full 10-million-command trials. Parentheses give the minimum and maximum. RSS is the median of five process high-water marks over startup, warm-up and measurement, in MiB.

| Trace | Active symbols | Sparse million commands/s | Dense million commands/s | Sparse / dense RSS |
|---|---:|---:|---:|---:|
| Narrow burst | 1 | 9.62 (9.24–9.86) | 10.33 (9.51–10.66) | 2.70 / 2.88 |
| Narrow burst | 8 | 8.95 (7.78–9.88) | 9.63 (9.14–10.68) | 4.25 / 5.27 |
| Wide price window | 1 | 7.79 (7.03–8.51) | 9.12 (7.94–9.70) | 2.70 / 2.88 |
| Cancellation wave | 1 | 14.86 (12.75–16.35) | 14.94 (14.18–16.25) | 2.58 / 2.72 |

Dense lookup increased median throughput in both burst variants. The cancellation medians differed by less than 1%, and the dense index was slower at seeds 72 and 74. Its fixed cost remains even for a single occupied level. For eight symbols the median process peak increased by about one MiB over the eight sparse books. Elapsed time alone cannot separate allocator, branch prediction and cache effects.

The single-symbol narrow burst produced median rates of **7.97 million executions/s** with the sparse index and **8.56 million executions/s** with the dense index. Their group-mean p50/p95/p99 values, taking the median of each per-trial percentile, were 101.12/115.92/130.04 ns and 94.83/102.88/113.75 ns respectively. These group-mean percentiles smooth single-request tail spikes.

Instrumenting ordinary global C++ `operator new` in a second executable separated profiling overhead from the timing trials. For seed 71, one 1,000-command narrow burst required 4,212 allocation calls and 427,216 requested bytes for the sparse index, compared with 4,075 calls and 487,232 bytes for the dense index. The single-level cancellation wave used 3,042 versus 3,041 calls. These are total requested bytes including temporary allocations. They exclude runtime internals that call malloc directly, custom aligned allocations and allocations outside the measurement window. No retained-heap or hardware cache-miss measurement is claimed.

## Reading a log and producing receipts

A versioned, little-endian synthetic corpus stores two 64-bit IDs and six 32-bit fields in each 40-byte record. Each 1,000-command file contains a separate eight-byte header. The generator writes the artifact to scratch storage before measurement. Each replay opens the same file, validates the header, reads and reconstructs commands, processes them in the same book and checks for trailing bytes. Reads follow an untimed warm-up and use the normal OS page cache and buffered C++ stream. Record-at-a-time replay performs an `istream::read` call per record; this does not imply one disk system call per instruction.

| Boundary | Commands per trial | Median commands/s | Median bytes of JSON emitted per trial |
|---|---:|---:|---:|
| Materialized commands, match and check | 100,000 | 9,507,021 | 0 |
| Buffered file, one record per read | 100,000 | 7,705,422 | 0 |
| Buffered file, 1,000 records per read | 100,000 | 8,060,832 | 0 |
| Materialized commands, match and check | 2,000 | 9,241,461 | 0 |
| C++, full JSON book after every command | 2,000 | 264,339 | 4,080,524 |
| C++, receipt per command, final book per session | 2,000 | 1,740,265 | 506,636 |
| WASM in Node, full JSON book after every command | 2,000 | 193,498 | 4,080,524 |

The JSON experiments construct the response string and consume its byte length. They do not transmit, persist or parse it. For batch checkpoints the receipt envelope contains an empty book array on intermediate commands. The final command includes the full visible state. Both encodings preserve all generated events. On seed 71, full encoding made 64,340 ordinary new calls for 1,000 commands, versus 13,123 with one complete checkpoint. The interchange fixture is benchmark-specific and carries no private market data.

Node v26.13.1 ran the same production matcher WASM. Module compilation and instantiation are outside the timer. The WASM driver sends each instruction through the i64 ABI and consumes the current buffer size. The native driver also computes a lightweight event checksum. The total encoded bytes agreed per paired seed; this length check complements the repository's separate full native/WASM parity test. These timings do not isolate the cost of WASM code generation from the different allocator, runtime and JS-to-WASM calls. [WASM driver](wasm.mjs) · [Full-frame parity test](../tests/parity.mjs)

## Authentic binary input

An optional local run used the pinned 21,099,606-byte Nasdaq prefix identified in the historical manifest. Five runs processed 726,443 complete frames each and reproduced the expected disposition counts. Median throughput was **11.52 million frames/s**, or **319.01 MiB/s** over the uncompressed framed bytes. The timer includes child process startup, file read, supported-field decoding, tracked-order reconstruction, summary generation and reading the result. It excludes compressed download, gzip inflation, per-frame event JSON output and matching. The prefix includes ancillary messages logged as unsupported, so this throughput is specific to its message mix. [Decoder](../history/itch.cpp) · [Input coverage and hashes](../history/manifest.json)

## Correctness and reproduction

The dense research index and sparse production index matched the independent reference on 15,000 generated commands across all five seeds and all three trace families. The check compared disposition, exact event sequence and engine order state after every command. Across all measured configurations, accepted counts, events, executions, shares, cancellations and a deterministic outcome checksum agreed per 1,000 commands within each workload and seed. The allocation build was checked against the same fingerprints. A million-command general differential run for the two production indexes remains a separate test.

From the repository root, Python 3.10+, a C++20 compiler and Node 22+ are sufficient for the native and WASM experiments. The optional plotting script used matplotlib 3.10.5. A fresh directory preserves the archived results.

```sh
scratch="$(mktemp -d)"
python3 perf/run.py --output "$scratch/new-results"
node perf/liquidity.mjs "$scratch/liquidity.json"
```

To add parser measurements with authorized local data, first run `python3 history/fetch_samples.py "$scratch/data"`, then `python3 perf/run.py --output "$scratch/with-parser" --private-itch "$scratch/data/prefix.itch"`. The parser input hash must match the recorded prefix. The measured source and WASM fixture digests can be compared with `perf/measurements.json`. For a small correctness check only, compile `perf/benchmark.cpp` with the flags above and run the resulting executable with argument `verify`. To regenerate the journal figures from the archived measurements, run `python3 perf/figures.py` with matplotlib installed. The [research journal](JOURNAL.md) connects each research question to its evidence, reproducible program and limits.
