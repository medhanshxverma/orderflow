# Waiting for an order acknowledgment

A durable local order takes milliseconds in this experiment. The C++ matcher is only one part of its path. A Python client encoded a limit order and sent it over an established loopback TCP session. The gateway decoded and validated it, invoked the actual native CLI over pipes, updated fill quantities and feed state, and committed its command and result to SQLite. The client read the execution report or all three reports associated with a crossing order.

## Matching scope

Five runs per protocol alternated resting sell orders with same-price crossing buys. Each run discarded eight warm-up orders and measured 50 orders, giving 125 observations per row. The workload is deterministic, with two shares per order at $100. Each client waited for its entire reply before sending another order. A single host monotonic clock spans the client and gateway threads. The native interval includes pipe transit, native execution, full book serialization and JSON decoding. No timestamps from remote hosts were subtracted. Venue risk evaluation covers only the profile's supported prices and quantities. Settlement, an exchange WAN, NIC hardware timestamps and queued multi-client contention were outside this study.

| Protocol and workload | Median | p95 | p99 | Maximum |
|---|---:|---:|---:|---:|
| FIX resting | 12.74 ms | 15.01 ms | 25.91 ms | 55.85 ms |
| FIX crossing | 12.67 ms | 16.84 ms | 21.24 ms | 21.80 ms |
| OUCH resting | 12.04 ms | 15.20 ms | 18.82 ms | 30.79 ms |
| OUCH crossing | 12.10 ms | 13.92 ms | 28.90 ms | 36.87 ms |

Resting FIX order 112 in run 1 took 55.85 ms. Its SQLite interval accounted for 50.29 ms. Median commit time ranged from 11.78 to 12.22 ms across the four cells. The recorded 3.15.2 Python study used an Apple M5, macOS 27.2.1 arm64, Apple clang 21 and C++20 -O2. TCP_NODELAY was enabled on both ends. The venue requested an 8 KiB send buffer. SQLite used its rollback journal, synchronous=FULL and fullfsync=ON. The study process's peak RSS was approximately 29.3 MiB, including client and gateway threads. The JSON records the baseline Git revision and actual matcher SHA-256. Percentiles use nearest rank. A percentile column combines observations across repeated runs. Percentiles of individual stages need not add to the same percentile of the round trip. [Recording and stage distributions](../public/data/orbit-protocol.json) · [Raw CSV in nanoseconds](../public/data/orbit-latency.csv)

## Profiling and a matched change

A separate Python 3.14 microbenchmark performed 50 warm-up calls and five trials of 3,000 operations. Median field decoding with offset collection cost 13.78 µs for FIX and 3.89 µs for OUCH. Encoding an ITCH Add took 0.76 µs. Instantiating a fresh consumer and applying that Add took 2.58 µs. cProfile's largest self-time entry was FIX parsing. Fixed-width decoding and tag regular-expression validation also appeared near the top. Python tracemalloc measured 5,363 peak traced bytes during the 1,000-cycle profiling workload. These figures describe Python allocations, independently of native resident memory. Hardware performance counters and cache misses were unmeasured. [Per-trial results and call-stack summary](profile-results.json)

To isolate the measured persistence bottleneck, the same process and filesystem stored 48 identical FIX payloads in SQLite under two transaction policies. Trial order alternated over five repetitions. Per-record commits took a median 1,152.06 ms for all records. Groups of eight took 146.34 ms. The grouped policy invites the first order to wait for the rest of its batch. Group formation and individual client latency were unmeasured in this isolated comparison. The TCP venue continues to acknowledge one command at a time after commit. No claim about full-system speedup follows from this SQLite-only result. [Matched experiment](profile_study.py)
