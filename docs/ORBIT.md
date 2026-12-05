# Orbit engineering case study

Medhansh Verma specified the scientific workspaces, design reference and research questions. Codex implemented the release and ran the experiments. The application is an interactive laboratory for electronic market mechanics. Its single synthetic instrument, three venues and ten default participants make it possible to inspect a whole simulated day on an ordinary client. The public release runs entirely on GitHub Pages.

## From a click to a transaction

```mermaid
flowchart LR
 visitor[Human ticket] --> scheduler[Deterministic event heap]
 actor[Independent seeded agent] --> scheduler
 scheduler --> risk[Identity, reservations and price bands]
 risk --> venues[OFX / LUX / ARC]
 venues --> matcher[C++20 FIFO matcher]
 matcher --> trades[Execution and double-sided ledger]
 trades --> feeds[Delayed reports and venue feeds]
 feeds --> actor
 trades --> history[Event IDs and parent links]
 history --> views[Theatre, Causal Lens, Notebook]
```

The public homepage is a static rendering of 200 real scheduler steps at seed 41. Its Sora headline and paused SVG load before the matcher. The first simulation action opens a worker and recreates that state. One persistent WASM instance owns each continuous venue book. The same JavaScript heap, auction rules and agent decisions run in Node and the browser. A branch restores from recorded initial conditions and external inputs, then verifies the complete logical state against the checkpoint. This design trades restore time for independent state validation. [Worker boundary](../public/orbit/worker.mjs) · [Kernel contract](../orbit/KERNEL.md) · [Headless runner](../orbit/headless.mjs)

Every submitted order carries its owner. A self-match preflight sees hidden reserves. The risk gateway checks aggregate cash or inventory reservations before admitting the order at a venue. The execution ledger transfers inventory, cash and fees using integer fixed-point prices. The recipient learns about the fill on a later delivery event. At default seed 1579, 55 trades transferred 330 shares. Ten accounts plus the fee treasury conserved exactly 1,400 shares and 10,000,000,000 cash quanta. Two runs driven by native frames matched the full WASM logical SHA-256 across 190 venue commands. [Verification records](../orbit/kernel-verification.json)

## Designing a scientific interface

On the opening screen, the dark field and inclined orbital paths follow the supplied concept. Actual participants, routing services and venues occupy stable positions. Marks require recorded messages. Selecting a node reveals the exact quantities and simulated timestamps behind the diagram. The asymmetric copy and figure retain the reference’s three clear entry points and give the visitor a direct route into the machinery. The mobile layout puts the simulation controls and keyboard-accessible selectors in a single column. Midnight and Daylight have separate palettes, while Exhibition changes the layout. [Scene renderer](../public/orbit/scene.mjs) · [Design tokens](../public/orbit/orbit.css)

The Theatre, queue, event graph, holdings and notebook read the same worker session. The research worker creates isolated simulations for sweeps, cloned by seed or from an explicit checkpoint. The protocol inspector and historical data viewer label their independent source recordings. A protocol order ID can be meaningful only inside its recording. The FI-2010 study uses recorded data with a different sampling and labeling protocol from the artificial market. [Controlled experiment protocol](../orbit/research/PROTOCOL.md) · [Historical coverage](../orbit/research/HISTORY.md)

## Where the research changed the interpretation

- Fee-adjusted routing filled more shares on average across eight paired seeds and produced a higher mean shortfall than nominal-price routing. Delayed observations and incomplete parents affected the comparison. [Fragmented-market study](../orbit/FRAGMENTED_MARKET.md)
- Under thin provision, immediate execution filled 38.625 of 40 shares on average at 5.05 bp shortfall. POV filled 27.375 at 3.88 bp. Marking residual shares at the deadline makes completion essential context for that ranking. [Execution Arena](../orbit/research/EXECUTION.md)
- Similar quote persistence, 79.44% synthetic and 79.40% historical, hides a difference of 92 versus 200,269 usable transitions. This comparison cannot establish market calibration. [Realism study](../orbit/research/REALISM.md)
- On the original 44,848 FI-2010 forward transitions, all four models predicted the stationary class. Their 74.80% accuracy and 0.2853 macro F1 matched the majority classifier. Directional recall was zero. The subsequent dated forest’s classification results provide no measured net trading profit. [Original study](../quant/RESEARCH.md) · [Dated evaluation](../quant/v02/REPORT.md)
- The median local order acknowledgment took 12.04–12.74 ms across four FIX/OUCH workloads. SQLite FULL commit dominated this particular loopback setup. A native throughput number without durable acknowledgment measures a different boundary. [Latency report](../protocols/ACKNOWLEDGMENT.md)

## Reproduce

Run the following commands from the repository root. The checked-in WASM files allow browser and headless operation without a WASI SDK. Install WASI SDK 34 to rebuild them.

```sh
npm ci
make test
node orbit/verify-kernel.mjs
node orbit/auction-audit.mjs
node orbit/verify-rewind.mjs
node orbit/verify-analyst.mjs
node orbit/research/test-helpers.mjs
node orbit/research/test-runs.mjs
node orbit/research/test-ui.mjs
python3 protocols/test_protocols.py
node scripts/render-home.mjs
python3 -m http.server 8080 --bind 127.0.0.1 -d public
```

Run `node orbit/headless.mjs --steps 200 --snapshot snapshot.json` to capture a simulation. Run `node orbit/headless.mjs --restore snapshot.json --branch treatment --steps 64` to resume a branch. Full experiment generation, historical acquisition, native checkpoints and private PostgreSQL have separate commands and resource boundaries. Keep local recordings, credentials, database files and model weights outside the repository. See the [research reproduction guide](../orbit/research/README.md), [local protocol runbook](../protocols/README.md) and [private setup](../institution/README.md).

## Research and operational boundaries

The synthetic risk checks and execution policies are intentionally bounded. The public app has no broker transport or provider secrets. A real broker session requires separate private credentials. Multi-host failover, certified exchange protocol conformity, full-day verification of the four additional Nasdaq prefixes, calibrated options quotes, a physical-device accessibility assessment and general-purpose model reasoning are outside the evidence. Guest notes need browser-local storage or export. Private research imports remain opt-in, owner scoped and size limited. [Acceptance matrix](ORBIT_ACCEPTANCE.md)

## Package a release

Run `python3 scripts/package-release.py --revision v0.3.0 --version v0.3.0 --out build/release`. The script checks every member against its Git blob and emits the source ZIP, self-contained public ZIP and SHA256SUMS.txt. Serve the contents of the extracted public directory over HTTP. Running the files directly from a filesystem URL lacks the worker and fetch origin required by the application.
