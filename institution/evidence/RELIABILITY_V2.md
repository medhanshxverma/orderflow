# Recovery while the market keeps trading

**Question.** Can a restarted gateway identify the correct caller’s reply, can two writers recover under sustained trading, and can two simultaneous orders spend the same cash?

## A wrong acknowledgment in v0.1

A disposable sender wrote command 1 to a live shard and exited with code 30 before reading its reply. A fresh gateway then submitted command 2 on the surviving IPC connection. Against the tagged v0.1.0 source, command 2 received order 1 and sequence 1. The writer had a durable command log, yet the gateway routed a valid acknowledgment to the wrong caller.

V0.2 generates an independent correlation ID for each transport attempt. The gateway accepts only a matching reply while its deadline remains open. A retry gets a new transport ID and retains its original durable command ID. The same probe returned order 2 and sequence 2. Both variants used the same native executable. [Probe results](v02-orphan-reply.json) · [Reproduction](../cluster/probe_gateway.py)

## Continuous two-shard workload

Three trials used seeds 615–617. Each trial maintained two independent native books with 32 standing bids and 32 standing asks per symbol. Each of 850 cycles per symbol removed five shares through either a selected cancellation or a FIFO market execution, then replenished that side. The harness checked every FIFO counterparty against a separate queue. Each shard retained its logical history across the trial. A restarted matcher reconstructed the same prefix from durable storage.

Each trial compared 3,536 final command receipts against journal outcomes, including reconciled ambiguous deliveries. Across 10,608 comparisons there were zero missing, extra or different outcomes.

| Seed | Receipts compared | Receipt differences | Gateway p50 | Gateway p99 | Largest sample |
|---:|---:|---:|---:|---:|---:|
| 615 | 3,536 | 0 | 0.226 ms | 0.933 ms | 42.814 ms |
| 616 | 3,536 | 0 | 0.224 ms | 0.880 ms | 60.641 ms |
| 617 | 3,536 | 0 | 0.225 ms | 0.932 ms | 109.172 ms |

Latency covers instrument dispatch, local IPC, C++ matching, full-book JSON encoding and durable SQLite commits. The sample includes cold and faulted calls issued by the ordinary workload helper. Explicit reconciliation probes and promotions have separate timing boundaries. The shorter v0.1 study used a different book size, workload and timing scope. The [recording](v02-recovery.json) gives the platform, executable hash, per-trial result digests, latency quantiles, phase durations and lag samples.

| Fault or delay | Observed result |
|---|---|
| Worker exits after replaying 457 commands of a 914-command prefix | The older still-running leader refused a write. The next promotion replayed all 914 commands. |
| Gateway dies with an unread committed reply | The next order received its own reply. Retrying the earlier command retrieved its original receipt. |
| Close only the ALPHA IPC channel | An ALPHA submission failed. BETA continued to process orders. Replacing the gateway restored ALPHA. Two close/reconnect cycles ran per trial. |
| Shard exits before commit | Retrying produced a fresh commit with the expected sequence. |
| Shard exits after commit and before reply | Retrying returned the stored outcome. |
| Limit standby catch-up to 64-row batches | Its sequence advanced by exactly the batch cap when behind. BETA reached 1,768 commands of observed lag and then caught up completely. |
| Alter a native outcome, indexed client ID or source-log suffix | Each damaged copy refused promotion. Replica catch-up refused a source head whose claimed suffix was missing. |
| Alter a derived snapshot | The replacement discarded the snapshot and restored the native result from its full journal. |
| Damage an early row in the separate replica | The restarted consumer rejected its prefix before reporting a healthy position. |

The receiver verifies its local replica prefix at first use for each symbol after startup. During catch-up it checks source linkage, batch length and head at synchronization. A failed batch rolls back. The recovery path compares the indexed client ID to the command’s ID to protect receipt lookup. In the collateral variant, promotion derives expected holdings, cash and order reservations from the fixture’s opening portfolios, owner bindings and committed native output. [Recovery implementation](../cluster/lab.py) · [Collateral reconstruction](../cluster/collateral.py)

## Two writers, one budget

Separate account-bound gateway processes sent competing buy limits to ALPHA and BETA against $100 of synthetic cash. Each request needed $60. Both were dispatched before either result was awaited. The harness alternated send order and process scheduling determined which writer acquired the shared SQLite write lock.

In all 64 rounds exactly one order rested and one was declined. The largest reservation was $60. Releasing the winner’s reservation restored the $100 balance. ALPHA won 27 rounds and BETA won 37. The experiment imposes no fairness guarantee. In a separate fault, shifting one cent between wallets preserved the total dollars in circulation. Per-account reconciliation detected the incorrect allocation and refused promotion.

## Broker uncertainty across operator restarts

A spawned local operator wrote its intent into one database. A separate synthetic venue stored the accepted order in another. One run terminated the operator before the venue committed. Another terminated it after the venue committed. These experiments used synthetic inputs and local database operations.

| Termination point | State after operator restart | Lookup result | Venue orders |
|---|---|---|---:|
| Before venue commit | Uncertain, fresh submissions blocked | No confirmed record; original intent stays uncertain | 0 |
| After venue commit | Uncertain, fresh submissions blocked | Matching original client ID resolves to new | 1 |

There were zero automatic resubmissions. Missing, conflicting and stale lookups now quarantine the command while retaining its last confirmed receipt. Cancellation uncertainty blocks fresh submissions until the original order reaches a reconciled terminal status. An unresolved outcome can require independent operator investigation. [Crash fixture](../tests/broker_recovery_v2.py) · [Recorded observations](v02-broker-crashes.json)

New checks cover nanosecond RFC3339 ordering, offset equivalence, inconsistent cumulative fills, changed average price for an unchanged quantity, legacy receipts, oversized/nonfinite broker data, lost cancellation responses and repeated polls. An unchanged receipt produces no duplicate audit transition. Once a timestamp has been observed, a missing or older one cannot supersede it. A terminal receipt can be polled at a later timestamp with identical economic state. [Reconciliation test source](../lab/test_broker_v2.py) · [28 private-suite tests](v02-private-tests.txt) · [Loopback HTTP and DOM regressions](v02-integration.txt)

## Scope and residual failure modes

The experiments use one Darwin arm64 host, one trusted coordinator, local IPC and SQLite WAL with FULL synchronous commits. The primary and replica share a physical failure domain. Physical power loss, cross-host consensus, multi-host network partition and external brokerage delivery were outside the verified scope. SQLite serializes collateral-relevant commits across symbols. An operator with full storage access could rewrite data and its reference hashes. The local collateral verifier assumes the documented opening inventory and trusts recorded ownership bindings. The public guest application has no private execution routes.

## Reproduce

From the source repository:

```sh
make native
python3 institution/cluster/experiment_sustained.py --engine build/orderflow --output recovery-v2.json
python3 institution/cluster/probe_gateway.py --checkout . --engine build/orderflow
python3 institution/tests/broker_recovery_v2.py --output broker-crashes-v2.json
python3.14 institution/local.py test --state-dir ../orderflow-private-state
python3.14 institution/local.py stop --state-dir ../orderflow-private-state
```

For the v0.1 comparison, unpack the tagged source into a temporary directory and pass that directory as the probe’s checkout. The infrastructure experiments create disposable synthetic databases and stop their own shard processes. Set up PostgreSQL once with the [private runbook](../README.md). For the HTTP and private DOM checks, start the private application as described there.
