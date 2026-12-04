# Continuous native matching

The guest demo and original CLI still admit 4,096 distinct commands and 2,048 order identities per session. The additional native executable uses the same matching and price-time queue implementation with three independently configurable limits. Run `make native`, then `build/orderflow-stream 16384 8192 8192 < tests/stream.commands`. The arguments bound active admissions, recent command receipts and recent terminal orders respectively. Each accepts 1–1,000,000. A new admission requires a free slot even when the instruction might match immediately. Cancellation and replacement remain available at capacity.

## Identity and ownership

A single writer owns the order vector, price maps, linked FIFO indices and ID-to-slot hash table. The two ends of a price level and each neighbor link store integer slot numbers. Vector relocation preserves those links. Cancellation locates an active order by ID in expected constant time, unlinks its two neighbors, and removes an empty price level in logarithmic time. No external ticket holds a pointer or slot number.

On completion, the writer removes the order from the live ID map, copies its final state into a bounded FIFO archive and puts the slot on a free stack. Admission overwrites all old fields and reinitializes queue links. A replenished iceberg still goes to the price-level tail. A partially filled order keeps its slot. A single incoming command can retire many makers. Recent final states are available by logical ID through `archived(id)`. The archive and receipt windows are independent.

Fresh commands must have strictly increasing positive 64-bit IDs, with gaps allowed. Newly admitted orders have their own strictly increasing ID sequence. Cancels and replacements target an existing ID. A retained, identical command returns its original disposition with an empty event list. A different payload under that ID returns conflict. A command at or below the high-water mark whose receipt has aged out returns “outside retained identity window” and never executes. This also applies to a missing order ID below the admission high-water mark when its terminal record is unavailable. That response deliberately covers both skipped and retired IDs. The bounded browser contract keeps its original arbitrary IDs and complete session receipts.

The order limit bounds integer slot indexing. Each valid instruction has a maximum quantity of one million. FOK preflight subtracts eligible remaining quantities until the requested amount is covered. Events and price-time priorities use signed 64-bit counters. A pre-admission headroom check reserves enough sequence space for a worst-case trade and refresh per share. Allocation failure poisons a continuous instance. Replace it and replay its acknowledged journal before accepting a retry.

## Durable entry point and snapshot

```sh
make native
python3 scripts/stream.py build/stream.db --limits 16384 8192 8192 --snapshot build/checkpoint.db < tests/stream.commands
echo state | python3 scripts/stream.py build/checkpoint.db --limits 16384 8192 8192
```

The native process emits a disposition and new events for every command. Its `book` field is empty in ordinary stream receipts. A separate `state` input returns current resting records. Within a price level, compare `priority` to recover queue order. Recycled vector position has no time meaning.

The Python wrapper takes a local single-writer lock, replays the journal into a fresh process, checks the hash chain of canonical inputs and exact output frames, and verifies the stored record count and terminal digest. It commits the command, digest and tip in one synchronous SQLite transaction before flushing its response. If the process dies before commit, the unacknowledged attempt is absent. If it dies after commit, retry semantics derive from the restored receipt window. The snapshot is a consistent SQLite backup containing the input prefix, configuration and integrity metadata. Restoring costs O(history). An independently advanced snapshot is a separate branch and must not be used as a second writer to the original journal.

Hot memory scales with active slots, high-water storage, price levels, the two configured windows and the largest command output. The journal grows with submitted commands including retries. This edition supplies no automatic journal compaction, cross-machine fencing or protection against intentional coordinated rewrites. Disk exhaustion or failed commit stops the wrapper before it reports that attempt as acknowledged.

## Before and after

Twenty trials used the same C++ driver, Apple clang 21 at -O2, one process per configuration and seed (41–45). The driver chooses an occupied ID, cancels it and posts a new same-side limit at its price across 64 side/price combinations. Each trial measured 262,144 commands, half cancels and half placements. Repeated-session trials rebuild and repopulate after every 1,024 timed commands. Continuous trials use a single session. The larger sustained configurations cannot be admitted by the original contract. The same 512-order repeated-session comparison measures the bookkeeping cost independently of reset avoidance.

| Matcher and workload | Median M commands/s | Median trial p99 | Median trial p99.9 | Median counted allocations | Max order slots |
|---|---:|---:|---:|---:|---:|
| v0.1, 512 orders, repeated | 7.06 | 84 ns | 1,250 ns | 787,456 | 1,024 |
| v0.2, 512 orders, repeated | 6.46 | 125 ns | 1,125 ns | 922,112 | 512 |
| v0.2, 512 orders, continuous | 9.35 | 125 ns | 167 ns | 917,532 | 512 |
| v0.2, 8,192 orders, continuous | 7.85 | 167 ns | 209 ns | 917,525 | 8,192 |

Throughput includes command generation, instrumentation, result disposal and session rebuilds after initial warm-up. Per-submit latency covers matching and the new event vector. Allocation counts capture scalar C++ allocations inside submit, excluding warm-up, rebuilds, result destruction, JSON and disk. The 8,192-order run used median resident memory of 3.36 MiB after warm-up, 4.55 MiB halfway and 5.56 MiB after timing. This includes allocator retention and the driver's 2 MiB latency vector, whose pages are written during measurement. Slot occupancy was bounded. Resident memory did grow. Timings in the tens of nanoseconds are close to clock granularity. These samples give no durable-service or live-venue throughput guarantee.

[Trial records](../perf/continuous.json) · [Driver](../perf/continuous.cpp) · [Reproduce with the v0.1.0 tag available](../perf/continuous.py) · [Extreme and sustained contract checks](../tests/stream.cpp) · [Allocation recovery checks](../tests/allocation.cpp) · [Journal recovery and corruption checks](../tests/stream_journal.py)
