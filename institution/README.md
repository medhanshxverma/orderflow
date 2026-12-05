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

Migrations use the cluster bootstrap role. The HTTP listener uses a separate database role with table and sequence access and no database-creation or role-administration privileges. The private UI listens on `http://127.0.0.1:8765/`. Register a local handle, save a watchlist or research result, preview a simulated order, confirm the review, and step through partial fills. Export and account deletion are available under Account data. A research note accepts plain text. Each other collection also accepts JSON. The asset pages are same-origin and use the server session.

An existing PostgreSQL 18 installation can be selected with `--pg-bin /path/to/postgresql/bin` on setup. The optional binary bootstrap supports macOS and Linux on x64 or arm64. The executed bootstrap and private integration runs used macOS arm64 with Python 3.14 and PostgreSQL 18.7. The bundled test suite creates and removes a temporary test database.

With the private listener active, check a real HTTP round trip from another terminal:

```sh
python3 institution/tests/http_smoke.py
```

The smoke test registers a random throwaway identity, runs a native price-sweep job, saves a record, submits a fake order, checks its fill and deletes its own data. Stop the foreground HTTP process with Control-C, then stop PostgreSQL:

```sh
python3.14 institution/local.py stop --state-dir "$state_dir"
```

A subsequent start reuses the saved data. Back up the state directory after shutdown and protect the backup like the original. The runserver configuration is intended for one trusted local machine. Hosted identity, TLS termination, account recovery, protected backups and a production multi-process request budget require separate deployment work.

## Private API

Read [the OpenAPI contract](openapi.json). Fetch `GET /v1/session` to obtain a CSRF token and keep the cookies. JSON changes require the `X-CSRFToken` header. Sign-in rotates the session and CSRF token. Private collections share owner-scoped CRUD, with a 100-item limit per account, 120-character titles and bounded JSON content. PostgreSQL cascades deletion of workspace items, simulated accounts and reviews when their owner deletes the account.

The deterministic fake broker uses a $9.95/$10.00 synthetic quote and an initial $1,000 of synthetic cash. Confirmation consumes a 45-second review bound to its exact immutable ticket. The account row is locked before validation and state mutation. Each step fills up to three shares when executable. Working buys reserve cash and working sales reserve long shares. This adapter exercises broker integration boundaries independently of the C++ exchange.

## Durable native research jobs

The private interface queues price sweeps, FIFO fills and cancellation-pressure studies. The launcher builds the native C++ matcher, starts a background worker with a restricted PostgreSQL role and stops it with the HTTP process. A C++20 compiler and Make are required. Each scenario accepts 1–24 resting orders and 1–50 whole shares per order. A sweep places asks one cent apart. A FIFO study uses one price level. Both end with a market order that leaves half a lot, rounded down. The cancellation workload removes alternating order IDs.

The caller supplies a UUIDv4 request key. The same user and parameters retrieve the original job. Different parameters under that key return a conflict. Completed or failed jobs may be deleted explicitly. Four active jobs and 32 retained jobs per owner, 64 active jobs across the service, and one worker per local launcher bound the queue. A PostgreSQL transaction lock serializes the quota and idempotency checks.

Workers claim ordered rows using SKIP LOCKED. Each claim creates a 30-second lease and writes a fresh token. A timeout ends the child matcher after five seconds. A worker crash leaves a job eligible for one further attempt after expiry. Conditional completion compares the token, state and deadline, so a delayed worker cannot publish over its successor. The valid scenarios generate at most 36 fixed-width commands. Native subprocesses receive a fixed binary path, a fixed command grammar and a minimal environment. Job results include integer-price trade notionals, event IDs, counterparties and the final native book.

Results and error statuses are owner-scoped through the jobs endpoint and account export. Account deletion cascades to the job rows. The implementation keeps database work and native execution in separate transactions. Failing a native job writes a generic bounded error, with no command-line or filesystem detail. [Queue and native computation](lab/jobs.py) · [Worker](lab/management/commands/runjobs.py) · [Tests](lab/test_jobs.py)

## Optional brokerage operators

[Paper configuration](config/paper.env.example) and [live configuration](config/live.env.example) show the independent variables. Keep each populated configuration and its SQLite journal in a separate operator-owned 0700 directory outside the checkout. An account owner must separately authorize genuine connectivity. The committed examples disable both modes. The local web server does not inherit brokerage credentials when launched through the provided helper.

The paper operator implements manual `preview`, `confirm`, `reconcile` and `halt` operations. A reviewed limit ticket expires after 45 seconds. In an authorized private configuration the terminal operator enters the exact review ID at a fresh confirmation prompt. The live entry point has the same contract with a separate credential namespace and fixed production hostname. No account was connected for this release. The source supports receipt reconciliation and separately reviewed cancellation. Genuine paper submission, broker streaming and live verification remain outstanding.

```sh
python3 institution/paper_operator.py --help
python3 institution/live_operator.py --help
```

The adapter narrows the supported workflow to one permitted US equity, whole shares, DAY limit orders, a USD cash budget and long positions. It verifies the expected account ID, active status, asset permissions, regular-session clock, IEX quote age of at most ten seconds, and the absence of other open orders. A 5% price collar, $1,000 order limit, $2,000 projected gross limit, 100-share order limit and 150-share position limit apply at review and confirmation. Missing, stale or unsupported state declines the operation. Operator account activity outside this process can race broker reads. A venue check remains authoritative. The configuration assumes exclusive operator access to the sandbox account.

The journal commits a single-use submission intent before HTTP submission. A lost response leaves that intent uncertain. The operator queries the original client order ID and checks instrument, quantity, side, type, limit price and time in force before updating the journal. An unresolved row blocks new submissions. The halt command creates a durable stop marker and affects new orders. For an existing order, the receipt operation displays its reconciled cumulative fills, average price and status. A separate cancellation authorization flag gates preview-cancel and confirm-cancel. Confirmation re-reads the original broker identity, exact ticket, fill count and state. A changed fill invalidates that review. A single durable cancellation intent precedes DELETE for the one verified broker UUID. An HTTP 204 leads to another status lookup. A fill that wins the cancellation race remains a fill on the private receipt. [Alpaca single-order cancellation](https://docs.alpaca.markets/us/reference/deleteorderbyorderid-1)

Alpaca documents different paper and live credentials and endpoints, IEX access for paper-only accounts, and simulation differences including queue position. Its API defines the client order ID lookup used for reconciliation. Interactive Brokers' Web API is an investigated alternative with a separate authorization flow. Supabase Auth is a hosted identity alternative. No external account provisioning occurred. [Paper trading](https://docs.alpaca.markets/us/docs/paper-trading) · [Place an order](https://docs.alpaca.markets/us/reference/postorder) · [Lookup by client order ID](https://docs.alpaca.markets/us/reference/getorderbyclientorderid) · [IBKR Web API](https://www.interactivebrokers.com/campus/ibkr-api-page/web-api-trading/) · [Supabase Auth](https://supabase.com/docs/guides/auth)

## The Analyst

Private deterministic mode returns the recorded recovery event corresponding to a valid integer step. An optional local Ollama mode ranks the recording for a bounded natural-language query and returns a verified excerpt selected by evidence ID. The provider can choose an existing citation. The API grants no execution, configuration, account-data or credential tools. Only public fixture text reaches the provider.

The local setup supports a fixed llama.cpp endpoint on loopback port 18181 and Ollama on loopback port 11434. Set ORDERFLOW_LLAMA_CPP_MODEL or ORDERFLOW_OLLAMA_MODEL for a model you have authorized. The client shortlists up to three public excerpts by word overlap and inverse document frequency, then supplies only those candidates to the local model. The response schema permits exact evidence IDs or an abstention. A single-concurrent-query budget limits local inference load.

A CPU run using Qwen2.5-0.5B-Instruct and llama.cpp b13000 selected the expected citation for five of six questions. One response pointed to the wrong event even though its excerpt matched the cited record exactly. The initial full-corpus run chose the wrong event for all three questions. An unrelated question produced an abstention and the private account export matched before and after inference. The Ollama transport has mock coverage. [Executed inference study](evidence/INFERENCE.md) · [Ollama chat API](https://docs.ollama.com/api/chat)

## Run the recovery experiment

```sh
make native
python3 institution/cluster/lab.py --engine build/orderflow --output recovery.json
python3 institution/cluster/experiment_collateral.py --engine build/orderflow --output collateral.json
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

These experiments use one machine, one coordinator and local IPC. Failure injection actually terminates matching gateway/shard processes at specific boundaries. The routing interruption is injected before local delivery. The experiment does not establish operation across physical network partitions, quorum recovery, cross-instrument atomicity, source-log authenticity under malicious rewrite, or survival of host/disk loss. SQLite serializes commits across shards. The independent [collateral experiment](../public/data/collateral.json) adds per-account limits to the multi-process gateway/shard path. The coordinator fixes each gateway’s synthetic account at startup. The writer checks unreserved cash across both symbols and free shares for the chosen symbol inside the same database transaction as matching. Ownership restricts cancellations and historical receipts. Native trade events transfer cash and shares. The native book supplies remaining reservations. Six inspected frames conserve $100 and ten ALPHA shares across a worker crash, a gateway exit, duplicate submissions and a failed pre-commit reservation. The 26 checks include an unaffordable cross-symbol bid and an uncovered sale. This small lab supports bounded GTC limits and cancellations. Account binding trusts the local coordinator. Preflight declines consume no durable sequence, so a new attempt can succeed after collateral changes.

## Verification and study

[Executed checks](evidence/README.md) · [Private threat model](SECURITY.md) · [Study and interviews](STUDY.md) · [Journal and recovery source](cluster/lab.py) · [Broker risk rules](broker/core.py) · [Workspace ownership](lab/views.py)

## V0.2 reliability studies

The [sustained recovery study](evidence/RELIABILITY_V2.md) compares the tagged and current gateway behavior after an unread reply, exercises continuous two-symbol traffic through mid-recovery process exits and measures replica lag. Additional private fixtures cover simultaneous collateral reservations and durable broker intent on either side of venue acceptance. The v0.1 recordings remain available for their original scenarios and hardware context.

### Orbit guest notebook import

In the guest Research Notebook, choose **Export** on one entry. Sign in to the loopback private workspace, select that JSON under **Research records**, and choose **Import selected notebook**. The complete selected record becomes an owner-scoped research item. Its original guest identity, full title, notes, configuration, summary and optional checkpoint remain in the content. The private list uses a 120-character display title. Importing a checkpoint stores it as data. It does not execute or restore it.

The authenticated CSRF-protected endpoint is `POST /v1/items/import-notebook`. It accepts one v1 synthetic v0.3.0 notebook object, at most 3,800,000 input bytes, 45 nesting levels and 250,000 JSON values. Unknown top-level fields, malformed UUIDs, invalid types, non-finite numbers and invalid text are declined. The existing 100-item owner limit and an 8,000,000-byte total workspace-content budget apply to imports. Exact repeats return the same private item. Conflicting versions of one guest UUID return 409. Different accounts may independently import the same guest UUID. Export and import are explicit user actions. [Request schema](openapi.json) · [Owner and quota tests](lab/test_notebooks.py)
