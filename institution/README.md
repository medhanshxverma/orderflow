# Private workspace and exchange recovery lab

OrderFlow has three separate execution surfaces. The public Trading Desk settles synthetic fills from a dedicated C++ WebAssembly worker. The local Django application stores user-owned research and runs a deterministic fake broker. Two terminal-only operator programs implement an optional Alpaca paper or live workflow. Each operator uses its own credentials, fixed host, account binding and journal.

## Run the private workspace

From the repository root, use Python 3.10–3.14, a local PostgreSQL installation with `initdb` and `pg_ctl`, or npm for automatic installation of a pinned PostgreSQL binary. The setup command creates a virtual environment and a PostgreSQL cluster in the selected private directory. It generates the session key locally and starts PostgreSQL on an owner-only Unix socket. The example stores private state in a sibling directory.

```sh
state_dir="$(pwd)/../orderflow-private-state"
python3.14 institution/local.py setup --state-dir "$state_dir"
python3.14 institution/local.py test --state-dir "$state_dir"
python3.14 institution/local.py start --state-dir "$state_dir"
```

The private UI listens on `http://127.0.0.1:8765/`. Register a local handle, save a watchlist or research result, preview a simulated order, confirm the review, and step through partial fills. Export and account deletion are available under Account data. A research note accepts plain text. Each other collection also accepts JSON. The asset pages are same-origin and use the server session.

An existing PostgreSQL 18 installation can be selected with `--pg-bin /path/to/postgresql/bin` on setup. The optional binary bootstrap supports macOS and Linux on x64 or arm64. The executed bootstrap and private integration runs used macOS arm64 with Python 3.14 and PostgreSQL 18.7. The bundled test suite creates and removes a temporary test database.

With the private listener active, check a real HTTP round trip from another terminal:

```sh
python3 institution/tests/http_smoke.py
```

The smoke test registers a random throwaway identity, saves a record, submits a fake order, checks its fill and deletes its own data. Stop the foreground HTTP process with Control-C, then stop PostgreSQL:

```sh
python3.14 institution/local.py stop --state-dir "$state_dir"
```

A subsequent start reuses the saved data. Back up the state directory after shutdown and protect the backup like the original. The runserver configuration is intended for one trusted local machine. Hosted identity, TLS termination, account recovery, protected backups and a production multi-process request budget require separate deployment work.

## Private API

Read [the OpenAPI contract](openapi.json). Fetch `GET /v1/session` to obtain a CSRF token and keep the cookies. JSON changes require the `X-CSRFToken` header. Sign-in rotates the session and CSRF token. Private collections share owner-scoped CRUD, with a 100-item limit per account, 120-character titles and bounded JSON content. PostgreSQL cascades deletion of workspace items, simulated accounts and reviews when their owner deletes the account.

The deterministic fake broker uses a $9.95/$10.00 synthetic quote and an initial $1,000 of synthetic cash. Confirmation consumes a 45-second review bound to its exact immutable ticket. The account row is locked before validation and state mutation. Each step fills up to three shares when executable. Working buys reserve cash and working sales reserve long shares. This adapter exercises broker integration boundaries independently of the C++ exchange.

## Optional brokerage operators

[Paper configuration](config/paper.env.example) and [live configuration](config/live.env.example) show the independent variables. Keep each populated configuration and its SQLite journal in a separate operator-owned 0700 directory outside the checkout. An account owner must separately authorize genuine connectivity. The committed examples disable both modes. The local web server does not inherit brokerage credentials when launched through the provided helper.

The paper operator implements manual `preview`, `confirm`, `reconcile` and `halt` operations. A reviewed limit ticket expires after 45 seconds. In an authorized private configuration the terminal operator enters the exact review ID at a fresh confirmation prompt. The live entry point has the same contract with a separate credential namespace and fixed production hostname. No account was connected for this release. Genuine paper submission, broker streaming, external cancel requests and live verification are outstanding.

```sh
python3 institution/paper_operator.py --help
python3 institution/live_operator.py --help
```

The adapter narrows the supported workflow to one permitted US equity, whole shares, DAY limit orders, a USD cash budget and long positions. It verifies the expected account ID, active status, asset permissions, regular-session clock, IEX quote age of at most ten seconds, and the absence of other open orders. A 5% price collar, $1,000 order limit, $2,000 projected gross limit, 100-share order limit and 150-share position limit apply at review and confirmation. Missing, stale or unsupported state declines the operation. Operator account activity outside this process can race broker reads. A venue check remains authoritative. The configuration assumes exclusive operator access to the sandbox account.

The journal commits a single-use submission intent before HTTP submission. A lost response leaves that intent uncertain. The operator queries the original client order ID and checks instrument, quantity, side, type, limit price and time in force before updating the journal. An unresolved row blocks new submissions. The halt command creates a durable stop marker and affects new orders. Orders already submitted need separate broker-side review. The lab does not implement live cancellation or automatic order retries.

Alpaca documents different paper and live credentials and endpoints, IEX access for paper-only accounts, and simulation differences including queue position. Its API defines the client order ID lookup used for reconciliation. Interactive Brokers' Web API is an investigated alternative with a separate authorization flow. Supabase Auth is a hosted identity alternative. No external account provisioning occurred. [Paper trading](https://docs.alpaca.markets/us/docs/paper-trading) · [Place an order](https://docs.alpaca.markets/us/reference/postorder) · [Lookup by client order ID](https://docs.alpaca.markets/us/reference/getorderbyclientorderid) · [IBKR Web API](https://www.interactivebrokers.com/campus/ibkr-api-page/web-api-trading/) · [Supabase Auth](https://supabase.com/docs/guides/auth)

## The Analyst

Private deterministic mode returns the recorded recovery event corresponding to a valid integer step. An optional local Ollama mode ranks the recording for a bounded natural-language query and returns a verified excerpt selected by evidence ID. The provider can choose an existing citation. The API grants no execution, configuration, account-data or credential tools. Only public fixture text reaches the provider.

If an operator already has an authorized local model running on loopback, the private server can read `ORDERFLOW_OLLAMA_MODEL`. The client posts to a fixed loopback endpoint and checks the returned ID. Unknown IDs and extra response fields fail. The deterministic path and mock provider checks ran. A local inference service and model were unavailable for connected verification. [Ollama chat API](https://docs.ollama.com/api/chat)

## Run the recovery experiment

```sh
make native
python3 institution/cluster/lab.py --engine build/orderflow --output recovery.json
node institution/tests/desk.mjs
```

Each symbol receives a dedicated shard process and native C++ matcher. A separate gateway validates the command envelope, routes it and forwards acknowledgments. A coordinator assigns monotonic writer generations inside SQLite. A read-only consumer copies and verifies committed rows into an independent local database on request. The reference recording uses two symbols, 16 timed commands and an asynchronous consumer. The p95 is the nearest-rank sample percentile and includes cold-start transport cost. Consult the [recording](../public/data/institution.json) for raw latencies and observed recovery metrics.

```mermaid
flowchart LR
    G[Gateway] --> A[ALPHA shard and C++ matcher]
    G --> B[BETA shard and C++ matcher]
    C[Coordinator] --> J[(SQLite WAL and writer generations)]
    A --> J
    B --> J
    J --> R[Verified asynchronous consumer]
    R --> D[(Separate local replica)]
```

The command's canonical content and full native output, per-shard sequence, previous checksum and new head become durable in one FULL-synchronous transaction. The write transaction compares the leader generation and serializes competing commits. Duplicate content under the same client ID returns the original output. Conflicting payloads reject. A process crash after committing but before replying is reconciled through that same original ID.

A promoted process replays the complete journal into a fresh C++ instance and checks each output against the recorded result and hash chain. Every fourth command stores a derived book snapshot. A damaged snapshot can be discarded. A missing log suffix conflicts with the separately maintained durable head and blocks promotion.

These experiments use one machine, one coordinator and local IPC. Failure injection actually terminates matching gateway/shard processes at specific boundaries. The routing interruption is injected before local delivery. The experiment does not establish operation across physical network partitions, quorum recovery, cross-instrument atomicity, source-log authenticity under malicious rewrite, or survival of host/disk loss. SQLite serializes commits across shards. The cluster gateway constrains command fields. Multi-account collateral enforcement currently belongs to the separate private broker lab.

## Verification and study

[Executed checks](evidence/README.md) · [Private threat model](SECURITY.md) · [Study and interviews](STUDY.md) · [Journal and recovery source](cluster/lab.py) · [Broker risk rules](broker/core.py) · [Workspace ownership](lab/views.py)
