# Executed private and infrastructure verification

| Check | Result | Evidence |
|---|---|---|
| PostgreSQL workspace, authorization, CSRF, risk, receipts, cancellation and concurrent confirmation | Passed 22 test functions | [Django runner output](private-tests.txt) · [Broker and auth fixtures](../lab/tests.py) · [Native job fixtures](../lab/test_jobs.py) |
| Private startup and authenticated HTTP | Passed using a real loopback listener and PostgreSQL 18.7; job form, worker pickup and a genuine native result inspected in an in-memory DOM | [Verification output](integration.txt) · [HTTP script](../tests/http_smoke.py) |
| Distributed simulation | Passed 20 checks, 11 recorded frames, 16 compared acknowledged outcomes | [Recording and raw latency samples](../../public/data/institution.json) · [Process runner](../cluster/lab.py) |
| Cross-shard simulated collateral | Passed 26 checks in six frames; shares and cash conserved | [Collateral recording](../../public/data/collateral.json) · [Transaction and risk rules](../cluster/collateral.py) |
| Matching-engine Trading Desk | Actual WASM accounting checks passed; DOM interaction checks passed in jsdom | [Verification output](integration.txt) · [WASM test](../tests/desk.mjs) · [DOM test](../tests/ui.mjs) |
| Private Python package advisory scan | No known advisories returned for nine pinned runtime packages at execution on December 4, 2026 | [pip-audit JSON](private-dependency-audit.json) |
| Local connected Analyst | Six questions across one synthetic recording yielded five correct citations after retrieval | [Results, limitations and reproduction](INFERENCE.md) |
| Authenticated Alpaca sandbox and live brokerage | External checks blocked; no account authorization or credentials supplied | [Local contract tests](../lab/tests.py) |
| IBKR adapter | Official documentation investigated; adapter and connectivity unimplemented | [IBKR Web API](https://www.interactivebrokers.com/campus/ibkr-api-page/web-api-trading/) |

The bootstrap selected a clean PostgreSQL 18.7 data directory and generated a fresh Django session key. PostgreSQL used an owner-only Unix socket with TCP disabled. Django and the C++ process-shard lab ran on macOS arm64. The registry snapshot and timing measurements are specific to the verification system. The dependency scan used pip-audit with the private requirements file and fully enumerated package pins.

To run the optional DOM test, make jsdom 29 available to Node in a development directory and run node institution/tests/ui.mjs with that directory's node_modules on NODE_PATH. The test instantiates the shipped WASM and dispatches real DOM events in an in-memory document. It does not measure rendering pixels or browser accessibility.

## V0.2 extension

[The v0.2 study](RELIABILITY_V2.md) adds three continuous two-shard trials, cross-instrument reservation races, two operator process-crash cases and six defensive broker tests. The [28-test run](v02-private-tests.txt) includes the original 22 checks. The [new integration run](v02-integration.txt) exercised real loopback HTTP, the private research interface and the isolated guest WASM desk.
