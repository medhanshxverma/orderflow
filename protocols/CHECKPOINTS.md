# Recovering the continuous venue from a bounded suffix

The original SQLite journal still defaults to replaying the complete command prefix. To enable compaction, use a positive interval on the existing single-writer entry point.

```sh
make native
python3 scripts/stream.py /path/to/private/journal --limits 64 16 12 --checkpoint-every 128 < tests/stream.commands
python3 scripts/stream.py /path/to/private/journal --limits 64 16 12 --require-existing
```

The native OFC1 checkpoint records the configured live/receipt/terminal limits, exchange halt state, event and FIFO counters, logical ID watermarks, slot contents, free-slot reuse order, retained command/outcome FIFO and terminal archive. On load the engine rebuilds the active queue index by price-time priority. No process addresses or C++ object bytes are persisted. A versioned digest binds the checkpoint text to the journal record count and prefix hash. Restoration validates the digest and structure, then replays and verifies the suffix against the existing chain and acknowledged tip. Keep each recovered database paired with the same configured capacities.

Each ordinary command commits before the wrapper prints its reply. At the chosen interval, the wrapper obtains the native checkpoint after that command's journal commit. A second SQLite transaction writes checkpoint state, metadata and hash and removes the covered prefix. Readers recover either the prior representation or the new one. A failure after the command commit may leave an applied command without a client acknowledgment. Its exact retry returns its retained outcome with no new events. Conflicting content at the same retained ID still conflicts. Older IDs return the native outside-window result after receipt eviction. Receipt count is a logical identity limit independent of the checkpoint interval.

At most one current state checkpoint and a suffix shorter than the configured interval remain after successful publication. A crash before publication can leave one additional complete interval in the prior representation. Physical SQLite allocation follows its page reuse/high-water behavior. The checkpoint does not preserve the complete historical audit tape. Archive an existing journal separately when that history is required. The default interval of zero continues the unpruned behavior. The original full-database snapshot option remains available. The compacted checkpoint is a full bounded state; only the suffix is incremental.

## Interrupted transactions and integrity

The harness forcibly exited child writer processes at six barriers. These covered the instant before asking the engine for a snapshot, receiving the serialized state, inserting metadata before commit, deleting the prefix before commit, immediately after transaction commit and the start of restoration. In every case a fresh writer reproduced the control's full responses and book through the suffix. Two additional temporary test binaries added a process-exit hook immediately after serializing one order slot or reconstructing one slot. Each interrupted native worker stopped before acknowledgment. Reopening the journal with the ordinary production binary reproduced the control suffix byte-for-byte. [Native interruption evidence](native-interruption-results.json) Retained retries, conflicting retries, expired identities, FIFO ties, iceberg replenishment, resumed state and post-recovery matching were compared against the linear journal. Corrupted state, altered checkpoint height, missing checkpoint, truncated tail, changed tail command and a required missing database all failed recovery. The hash is an integrity check for accidental corruption. There is no external signature or independent monotonic witness against intentional replacement of an entire internally consistent database. Physical-media failure and independent-host durability were untested. [Fault harness](checkpoints.py) · [Recorded checks](checkpoint-results.json)

## Cost on the tested workload

Five paired runs alternated the two policies. Each trial applied 1,025 commands to a new database on the same Apple M5/APFS host. Repeating four-command cycles exercised partial iceberg fills, replacement and cancellation, with working state bounded at 64 live slots, 16 receipts and 12 terminal records. Timing used perf_counter_ns and included process start/stop for recovery. Both policies used identical per-command full-sync SQLite writes.

| Median measurement | Linear journal | Checkpoint every 128 |
|---|---:|---:|
| Journal file | 90,112 B | 32,768 B |
| Last checkpoint payload | 0 B | 844 B |
| Commands replayed | 1,025 | 1 |
| Recovery through first state response and process close | 21.94 ms | 7.31 ms |
| Build including all commits | 13.16 s | 13.53 s |

The median write time increased by about 2.8% while recovery time fell by about 67%. The Python benchmark driver peaked at 29,966,336 bytes RSS across the complete study. That process-wide maximum does not isolate the native worker or attribute memory to one policy. Larger order books and slower media can change the trade-off. [Paired trial records](checkpoint-results.json) · [Native state format](../engine/checkpoint.hpp) · [Journal entry point](../scripts/stream.py)
