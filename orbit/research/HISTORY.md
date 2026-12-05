# Four more historical market openings

Could the v0.2 ITCH decoder retain its reference and depth consistency across additional recordings and symbols? We downloaded four additional 8 MiB compressed prefixes from the official Nasdaq directory, starting at byte zero, on December 4, 2026. We verified SHA-256, decompressed within a 64 MiB bound and discarded only incomplete trailing frames. These four samples spanned 2,867,537 complete frames and 353 checkpoints. Each run reported zero unsupported messages, unmatched references, order discrepancies and aggregate-depth discrepancies. [Source manifest](sources.json) · [Nasdaq sample directory](https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH/) · [ITCH specification](https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/NQTVITCHSpecification_5.0.pdf)

![Complete frame counts by Nasdaq recording date](history.svg)

| Date | US Eastern source minutes | Frames | Checkpoints | Selected order records compared | Selected aggregate cells compared |
|---|---|---:|---:|---:|---:|
| 2019-01-30 | 03:03–04:19 | 721,022 | 89 | 18,256 | 15,686 |
| 2019-08-30 | 03:04–04:24 | 707,766 | 87 | 12,723 | 11,919 |
| 2019-10-30 | 03:02–04:10 | 729,902 | 90 | 7,352 | 6,648 |
| 2019-12-30 | 03:04–04:30 | 708,847 | 87 | 12,822 | 10,717 |

The C++ decoder applied every supported lifecycle event. The independent Python implementation separately parsed 23,184 selected display events using its own field definitions. We screened AAPL, AMZN, GOOG, INTC, MSFT, SPY, AMD, IBM, NVDA and TSLA. At each checkpoint it compared the union of live order IDs and their side, price and quantity, then separately compared aggregate cells by symbol, side and price. An unchanged order can appear in several checkpoints. Counts establish implementation agreement for the observed prefixes. The two parsers shared one feed, and invisible orders and exact queue priority are outside the reference check. [Decoder](../../history/itch.cpp) · [Independent comparison](../../history/independent_depth.py)

Combined with the three distinct v0.2 samples, the project has processed 5,015,208 frames across seven session openings with 616 checkpoint comparisons. The six-symbol v0.2 and ten-symbol v0.3 screens have different coverage. Complete compressed source sizes range from 3.52 to 4.76 GB for these new dates. The study inspected the bounded openings and makes no full-session claim. Public files contain coverage, checksums and quality counters. Raw exchange records, reference identities, prices and private derived books stay local. [v0.2 evidence](../../history/V02.md) · [New aggregate counts](../../public/data/orbit-research-history.json)

## Local observation interface

The Market Observatory accepts an operator-supplied single-venue NDJSON recording up to 1 MiB and 4,096 frames. Each frame declares observed mode, a mapped instrument, source sequence and UTC epoch milliseconds. Snapshots initialize both sides; incremental level messages replace quantity or delete a level. A sequence gap invalidates the book until a fresh snapshot. Duplicate or old sequences are ignored and counted, and backwards clocks invalidate incremental continuity. The UI displays the age at import and per-instrument quality without publishing the file or invoking a trading interface. There is no authenticated broker feed in this release. The instrument mapping and data-use rights for local files are the operator's responsibility. [Read-only adapter](../../public/orbit/research-feed.mjs) · [Quality regressions](test-helpers.mjs)

From the repository root, use a scratch directory outside the repository to reproduce the restricted-source validation.

```sh
scratch="$(mktemp -d)"
c++ -std=c++20 -O2 history/itch.cpp -o "$scratch/itch"
python3 orbit/research/history.py "$scratch" "$scratch/itch" > "$scratch/coverage.json"
cmp "$scratch/coverage.json" public/data/orbit-research-history.json
```
