# orderflow.

**Everything is connected.** OrderFlow is an interactive universe of electronic markets, directed by Medhansh Verma. The Orbit edition lets visitors inspect a participant, follow the events behind a fill, rewind a session, and compare controlled experiments.

[Open Market Theatre](https://medhanshxverma.github.io/orderflow/#theatre) · [Investigate a fill](https://medhanshxverma.github.io/orderflow/#causal) · [Compare execution policies](https://medhanshxverma.github.io/orderflow/#arena) · [Research reports](https://medhanshxverma.github.io/orderflow/#reports)

![Orbit homepage with an inspectable, paused synthetic market](docs/media/v03/overview.png)

**Try a reproducible interaction.** From the homepage, enter Market Theatre and step once. Open Matching Floor, select LUX, choose a market buy of four shares, review and confirm. Inspect the execution in Causal Lens. Open Time Machine to save a checkpoint, fork the session or rewind. Prices are integer ten-thousandths of a dollar and the clock is simulated milliseconds.

The original C++20 matcher runs in WebAssembly. A deterministic worker coordinates delayed feeds, auctions, three venues, participant accounts and fees. Historical studies retain their original splits and negative results. The private protocol study measured 500 durable loopback acknowledgments. [Engineering case study and reproduction](docs/ORBIT.md) · [V3 acceptance matrix](docs/ORBIT_ACCEPTANCE.md) · [Developer curriculum](STUDY_GUIDE.md) · [Limitations](docs/ORBIT_ACCEPTANCE.md#external-boundaries)

## Original release measurements

| Investigation | Observed result |
|---|---|
| Does FIFO storage change matching? | A scan oracle, list-based price map and intrusive queue agreed after each of 1,000,000 randomized commands. Native and WASM produced identical JSON on 500 additional fixture commands. |
| How fast is cancellation-heavy matching? | On Apple M5, intrusive queues processed a median 12.89M commands/s versus 11.40M for list nodes in the million-command alternating-cancel trials. This in-process measurement excludes serialization and durability. [180 native trials](public/data/benchmark.json) |
| Can the historical adapters explain displayed depth? | A bounded Nasdaq prefix yielded 726,443 complete frames. One ten-level GOOG LOBSTER day yielded 2,962,213 comparisons at observable levels and zero differences. [Coverage and methodology](history/README.md) |
| Did the historical forecasting models learn direction? | All four models predicted stationary on 44,848 retained forward transitions in FI-2010 CF1. Accuracy was 74.80%, macro F1 was 0.2853, and directional recall was zero. The majority baseline got the same classifications. [Timing audit and confusion matrices](quant/RESEARCH.md) |
| How close are the option calculations? | Eight European reference cases agreed with QuantLib 1.44 to within $0.000008 per unit. Twelve calendar-spread scenarios agreed within $0.0012 per 100-unit spread. [Numerical checks](public/quant/verification.json) |
| What survives a process crash? | A two-symbol, single-host experiment reconciled all 16 sampled acknowledged outcomes, with zero losses or duplicates. A truncated authoritative log stopped recovery. [Recorded events](public/data/institution.json) |

Get the [Orbit v0.3.0 release](https://github.com/medhanshxverma/orderflow/releases/tag/v0.3.0) for the edition shown above. The [v0.2 publication](https://github.com/medhanshxverma/orderflow/releases/tag/v0.2.0) extends those studies. The [v0.1.0 release](https://github.com/medhanshxverma/orderflow/releases/tag/v0.1.0) preserves the original code and evidence.

## Run locally

The public application is self-contained in `public/`. A static HTTP server is sufficient. The public simulation needs no account or network market feed.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 -d public
```

Open `http://127.0.0.1:8080/` in your chosen browser. Paths such as `/#derivatives` refresh directly under the repository base path.

Use a C++20 compiler, Make, Python 3.10+ and Node 24+ for the core checks. Native builds ran on macOS arm64 and in Linux CI. The WASM artifacts are already included.

```sh
make native
build/orderflow < tests/fifo.commands
make test
make sanitize
python3 scripts/session.py tests/fifo.commands --snapshot build/queue.json --digest
python3 scripts/session.py build/queue.json --order 9007199254740993
python3 scripts/session.py build/queue.json --book --digest
make benchmark
make runtime-bench
HISTORY_SANITIZE=1 python3 history/test_history.py
node quant/verify.mjs
node institution/tests/desk.mjs
```

To rebuild WASM, unpack [WASI SDK 34](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-34) and run `make wasm WASI_SDK=/absolute/path/to/sdk`. Run `make test` against the rebuilt artifacts. CMake users can build with `cmake -S . -B build/cmake && cmake --build build/cmake && ctest --test-dir build/cmake --output-on-failure`.

## Components

```mermaid
flowchart LR
    Ticket[Exchange ticket or replay fork] --> Worker[Web Worker]
    Worker --> WASM[C++ matcher in WASM]
    CLI[Native command stream] --> Core[Same C++ matcher]
    WASM --> Events[Book and lifecycle events]
    Events --> UI[Matching Floor and Order DNA]
    Feed[Private historical samples] --> Parse[ITCH and LOBSTER adapters]
    Parse --> Local[Local replay and validation]
    Research[Chronological studies] --> Evidence[Public release evidence]
    Evidence --> Studios[Quant Studio, Risk Office and Journal]
    Login[Private local session] --> PG[PostgreSQL workspace]
    Op[Separate manual operator] --> Gate[Private risk gateway]
```

| Explore | What runs |
|---|---|
| [Market Replay](https://medhanshxverma.github.io/orderflow/#replay) | Seek an event, inspect a heatmap cell, import an authorized local tape, or fork displayed depth into hypothetical queues. |
| [Market Laboratory](https://medhanshxverma.github.io/orderflow/#lab) | Run ten configurable matching and engine experiments, including an independent three-engine comparison. |
| [Quant Studio](https://medhanshxverma.github.io/orderflow/#quant) | Inspect folds, model outputs, calibration and errors on identified historical and synthetic series. |
| [Strategy Lab](https://medhanshxverma.github.io/orderflow/#strategy) | Change execution costs, inspect decisions and fills, or run an imbalance strategy in the C++ WASM exchange. |
| [Derivatives Studio](https://medhanshxverma.github.io/orderflow/#derivatives) | Reprice contracts, inspect Greeks, model multi-leg payoffs, rotate a synthetic volatility surface and examine missing nodes. |
| [Trading Desk](https://medhanshxverma.github.io/orderflow/#trading) and [Risk Office](https://medhanshxverma.github.io/orderflow/#risk) | Review simulated tickets with a separate account, inspect reservations and fills, and stress hypothetical exposures. |
| [Market Network](https://medhanshxverma.github.io/orderflow/#network) | Step through recorded process failure, stale-writer fencing, reconciliation and restart. |
| [Workspace](https://medhanshxverma.github.io/orderflow/#workspace) | Export or restore guest command snapshots. Authenticated workspaces run in the [private environment](institution/README.md). |

Use the Index for all destinations and Cmd/Ctrl+K for search. The Analyst offers read-only explanations with source references. Private paper and live adapter code is isolated from Pages. Credentialed broker execution was not tested. The scope of the single-host cluster, historical coverage, numerical assumptions, and other outstanding work are itemized in the [acceptance matrix](ACCEPTANCE.md).

## Learn, reproduce, contribute

- [Matching contract and ABI](docs/MATCHING.md) · [Benchmark methodology](docs/BENCHMARKS.md) · [Research evidence](EVIDENCE.md)
- [Dataset register](DATA_MANIFEST.md) · [Quantitative research environment](quant/README.md) · [Historical adapters](history/README.md)
- [Developer curriculum](STUDY_GUIDE.md) · [Worked solutions](docs/SOLUTIONS.md) · [Interview preparation](docs/INTERVIEWS.md) · [Reference library](docs/REFERENCES.md)
- [Threat model](SECURITY.md) · [Private setup and shutdown](institution/README.md) · [Maintenance and release status](STATUS.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Medhansh supplied the product direction, learning goals and specification. Codex assisted with software implementation, performed the documented experiments and prepared these initial reports. Contributions should include a reproducible issue or command, the observed and expected evidence, and a regression check for changed matching or accounting behavior. See [the project license](LICENSE).


[Seven illustrated research reports](perf/JOURNAL.md) · [Extended performance and liquidity studies](perf/README.md) · [Public performance and accessibility measurements](docs/PERFORMANCE.md)

For typed native callers, [the C++ library entry point](engine/exchange.hpp) distinguishes order and command identities, price, quantity, side, time in force and execution metadata. [Compile and run the example](tests/library.cpp) with `make test`.

## Download the release

[Source ZIP](https://github.com/medhanshxverma/orderflow/releases/download/v0.2.0/orderflow-v0.2.0-source.zip) · [Public site ZIP](https://github.com/medhanshxverma/orderflow/releases/download/v0.2.0/orderflow-v0.2.0-public.zip) · [SHA-256 checksums](https://github.com/medhanshxverma/orderflow/releases/download/v0.2.0/SHA256SUMS.txt)

To try the guest build locally, extract the public ZIP, enter its `orderflow-public` directory and run `python3 -m http.server --bind 127.0.0.1`. Open `http://127.0.0.1:8000/`. The source ZIP includes the native code, runbooks, research evidence and tested portfolio patch.
