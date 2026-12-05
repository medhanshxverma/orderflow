# Orbit research workspaces

The [controlled-branch](PARALLEL.md), [liquidity](LIQUIDITY.md), [execution](EXECUTION.md), [realism](REALISM.md) and [historical acquisition](HISTORY.md) reports contain figures, numerical results, assumptions and source links. The frozen core experiments used seeds 19, 37, 71, 97, 137, 173, 229 and 311. [Protocol](PROTOCOL.md)

| Workspace | Run or inspect |
|---|---|
| Parallel Universe Lab | Branch from a common genesis, later scheduler step or active workspace checkpoint. Compare paired differences, inspect ancestry and revisit a completed comparison. |
| Experiment Matrix | Inspect the measured 72-run grid or run a bounded 3 × 3 sweep using two of ten accepted parameter axes. Inspect individual seed outcomes and rerun a single cell. |
| Execution Arena | Compare five buy policies at two maker sizes or three parent sizes. Inspect source child IDs, fills, fees, venue allocation in JSON, arrival and end marks, opportunity cost and synthetic VWAP. |
| Strategy Workbench | Edit a constrained directed path of 8–12 typed nodes. Add a gain stage, change threshold, decision-time cap or IOC child size, connect ports, validate, save locally and re-run the research participant. Decisions show the delivered observation time. |
| Market Observatory | Inspect permitted FI-2010 change counts, compare synthetic two-sided quote persistence, review four historical prefix coverage reports or inspect an operator-supplied local recording. |

## Reproduction

Run these commands from the repository root. Node 22+ and the checked-in C++/WASM artifact suffice for the headless studies. The DOM integration check uses the project's existing development dependency `linkedom`. Figures require Matplotlib 3.10 or compatible.

```sh
node orbit/research/generate.mjs
node orbit/research/test-helpers.mjs
node orbit/research/test-runs.mjs
node orbit/research/test-ui.mjs
python3 orbit/research/figures.py
```

A downloaded experimental result can be replayed using `node orbit/research/reproduce.mjs result.json`. Single-seed current-workspace comparisons depend on the original snapshot and should be reproduced by restoring it in Time Machine. The published evidence contains synthetic order traces and licensed or count-only historical aggregates. Public source data use is described separately in the [Nasdaq ledger](sources.json) and [FI-2010 record](../../history/v02_sources.json).

The worker terminates on cancellation or navigation. Each run has fixed simulation, ensemble and graph budgets. A full matrix covers at most 72 sessions. No unattended runs or external broker operations are scheduled.
