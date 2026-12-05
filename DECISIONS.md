# Engineering decisions

## Orbit architecture

Use the same JavaScript scheduler and rule implementations on browser and headless hosts, with one independent C++ matching engine per venue. A full-state checkpoint is validated by deterministic input replay before publication in the worker. Render a genuine static opening, load simulation on interaction, and keep local protocol recordings separate from simulated time. [Rationale](docs/ORBIT.md)

1. **One C++ matcher in both runtimes.** WASI SDK 34 builds a small C++ reactor. The browser grants no filesystem, clock or network import to matching. The ABI accepts BigInt IDs and returns decimal-string IDs in structured JSON. A worker keeps matching and replay independent of the render thread.
2. **An independent correctness oracle.** The oracle selects the next execution by scanning all records. The list and contiguous-link engines share venue rules but use different FIFO indexes. Compare all three after every randomized command. See [the contract](docs/MATCHING.md).
3. **Bounded deterministic sessions.** Terminal identities and retry receipts live until session reset. Snapshot/restore stores the full command prefix, including rejected instructions. This preserves hidden state at the cost of O(commands) recovery. Verified local cluster journals add durable receipts.
4. **Data permissions at build time.** The public replay is synthetic. Private local files can enter the replay UI through explicit upload. Bounded source acquisition and public evidence summaries let others reproduce the validation runs without redistributing feed records.
5. **Chronological evaluation.** Frozen fixed-setting learners, purging where justified and train-only normalization bound leakage. A timing audit prompted an independently constructed forward target for the FI-2010 study. The unfavorable result is the published one.
6. **Static Pages and local services.** GitHub Pages supports the public guest app with a repository-relative base and hash routes. A separate local PostgreSQL backend provides authentication. The optional operator and inference processes are isolated from public routing. A second public host adds no required capability.
7. **Static editorial opening.** The homepage HTML is generated from the same landing component used by client navigation. Reserving the diagram aspect ratio removed the measured layout shift. Keep the initial snapshot synthetic and the ticket disabled until WASM initialization.
8. **Measured claims and attribution.** Screenshots are taken on remote Linux browsers. Measurements include the experimental boundaries and source. Project direction belongs to Medhansh, while these implementations and experiment executions were AI-assisted.

## Version 0.2

Separate the sustained native contract from the bounded guest contract. Strictly increasing admissions permit safe rejection of evicted identities using two high-water marks. Retain hot receipts and terminal records independently. Use single-writer SQLite replay for the optional durable path. Expose the generated initial floor before the visitor first requests execution, and load the existing portfolio iframe's real matcher on first use. [Native contract](docs/CONTINUOUS.md)
