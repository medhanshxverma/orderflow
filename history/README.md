# Historical reconstruction and replay

The public Liquidity Landscape runs an original 128-event synthetic tape. The same interface opens bounded historical files from local disk. The public build contains no Nasdaq or LOBSTER market observations. These adapters run separately from the simulator.

**Version 0.2.** The expanded study covers three Nasdaq opening prefixes and seven LOBSTER archives. The version 0.1 findings below preserve the original parser run. The current decoder handles the L and Y records that run counted as unsupported. [Version 0.2 findings and reproduction](V02.md) · [Pinned source manifest](v02_sources.json) · [Measured evidence](v02_evidence.json)

## Reproduce the studies

From the repository root, use a fresh private scratch directory. A C++20 compiler, curl and Python 3.10+ suffice for decoding and validation. The optional analytical export was tested with DuckDB 2.0.1. Check availability and the source terms for your intended use before retrieving the samples.

```sh
scratch="$(mktemp -d)"
python3 history/fetch_samples.py "$scratch"
c++ -std=c++20 -O2 -Wall -Wextra -pedantic history/itch.cpp -o "$scratch/itch"
"$scratch/itch" "$scratch/prefix.itch"
python3 history/lobster.py "$scratch/goog.zip"
python3 history/local_replay.py lobster "$scratch/goog.zip" "$scratch/goog.json" --limit 128
python3 history/local_replay.py itch "$scratch/prefix.itch" "$scratch/aapl.json" --decoder "$scratch/itch" --symbol AAPL --limit 128
HISTORY_SANITIZE=1 python3 history/test_history.py
python3 history/fetch_fi.py "$scratch/fi"
```

Choose **Source and local import** in Market Replay to inspect one of the JSON exports. Use the slider, arrow keys, elapsed seconds, event filters or bookmarks to navigate. Bookmarks last for the loaded tape. Each frame stores its own post-event depth snapshot, permitting direct indexed seek. The imported file stays in memory. Forking an authorized local snapshot constructs a hypothetical queue from its displayed levels.

```sh
python3 -m venv "$scratch/analysis"
"$scratch/analysis/bin/pip" install duckdb==2.0.1
"$scratch/analysis/bin/python" history/warehouse.py "$scratch/goog.json" "$scratch/warehouse"
```

The warehouse contains DuckDB tables and Zstandard-compressed Parquet files named `events`, `depth` and `provenance`. A full row comparison in both directions using SQL `EXCEPT ALL` returned zero differences on the tested 128-event local export. It had 2,560 depth rows. Neither format is read by the matching engine.

## Engineering study · recorded depth

**Question.** Can a streaming decoder apply recorded displayed-order changes, and do individual LOBSTER messages explain the supplied changes at observable prices?

**Nasdaq method.** Read the first 8 MiB of the gzip stream using a byte range and verify the pinned prefix hash. Inflate it locally and discard the 19 bytes of the incomplete final frame. Parse its two-byte unsigned big-endian lengths in source order. Quantities are shares. Time is nanoseconds since exchange-local midnight. Prices are integer ten-thousandths of a dollar. References are encoded as strings in JSON to preserve all 64 bits.

| Frame types | Implemented interpretation |
|---|---|
| S, R, H | System state, stock directory symbol and stock trading state |
| A, F | Add a displayed order, with size, side and price. Attribution is omitted from normalized output. |
| E, C | Decrement referenced displayed shares. C preserves the distinct execution price and printable flag. |
| X, D, U | Partial cancellation, full deletion, and replacement with a new reference |
| P, Q, B | Non-displayed trade, cross print and broken trade notice. These messages leave displayed orders untouched. |
| L, Y | Participant position and Reg SHO action. The field decoder validates flags and leaves displayed orders unchanged. |
| Others | Strict validation and local replay export stop at the offending frame. Count by type in summary mode. Emit type, time, locate and an unsupported flag in event mode. |

The C++ parser rejects an oversized frame, invalid supported length, unknown reference, duplicate add/replacement reference, oversized decrement or invalid side. Memory is bounded to a 1 KiB frame plus a 2-million-reference budget, including terminal IDs. It stops with the offending frame number when it encounters an unsupported resource requirement or structural error. Supply decompressed historical file frames starting from the same session's initial state. This decoder does not handle live transport recovery, arbitrary mid-session starting points or day rollover. The `--events` flag streams normalized NDJSON for local processing.

**Version 0.1 Nasdaq results.** The 2019-03-27 prefix yielded 726,443 complete frames, including 202,691 regular add messages, 31,713 replacements, 217 displayed-order executions and 31 non-displayed prints. There were 5,103 open orders at the end of the prefix. Of the 726,443 frames, 193,195 participant-position and 8,711 short-sale messages were recognized as unsupported. The observed stream ended during the early session. A 128-frame AAPL local export exercised symbol selection and incremental reconstruction. C, Q and B coverage comes from synthetic protocol fixtures in this suite. Full-session reconstruction and comparison to an independent Nasdaq depth feed remain unverified.

**LOBSTER method.** For each source row, pair the event with its supplied post-event snapshot and use the preceding row as the starting aggregate state. Predict an increase for a submission, a decrease for a displayed cancellation, deletion or execution, and no displayed change for a hidden execution. At every price visible in both truncated regions, compare the predicted quantity with the supplied quantity. A price inside the known interval that is absent has zero displayed shares. Quantity beyond the worst visible price is unknown. The first row has no preceding state. Cross and halt transitions are outside the validator's delta contract.

**Version 0.1 LOBSTER results.** The 2012-06-21 GOOG ten-level sample contained 147,916 paired rows. The check performed 2,962,213 comparisons with zero discrepancies. This verifies overlapping price-level deltas against supplied snapshots on one symbol-day. It does not independently establish the entire day from an empty book. Original order priority, the aggressing order, and the previously hidden depth revealed by a departing level are generally unknowable here. The local replay presents supplied snapshots and source row references.

**Figure.** The interactive Liquidity Landscape shows an exact column per successive observation interval at the displayed prices. Green bid bands and rust ask bands carry text alternatives in the inspection panel and table. The midpoint is calculated from both best prices. Diamonds mark available execution records, including non-displayed executions where available. Coincident timestamps occupy the same time coordinate and retain their source order in the step controls. An imported ITCH subset does not reconstruct late broken-print corrections to earlier chart markers.

**Version 0.1 acceptance.** The eight offline regression cases passed under AddressSanitizer and UndefinedBehaviorSanitizer on Apple clang 21.0.0, Darwin ARM64. Coverage includes the 14 malformed-input variants, extreme numeric fields, partial fills at another execution price, unknown messages, and local tape exports. The [raw run summary](evidence.json) and [data manifest](manifest.json) enumerate counts, hashes, omitted material and data boundaries.

## Source ledger and references

- **Nasdaq TotalView-ITCH 5.0.** The exchange protocol defines order references, price scale and message-specific side effects. The library keeps observed modifications separate from crossing logic. The validation prefix was obtained from the exchange's sample directory. Public redistribution rights for the feed were not established. [Protocol](https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/NQTVITCHSpecification_5.0.pdf) · [Official samples](https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH/)
- **LOBSTER.** The sample directory lists GOOG, AAPL, AMZN, INTC and MSFT at ten levels. AAPL, MSFT and SPY also appear at thirty and fifty levels. The ten-level GOOG case was selected for its small archive and full-day paired snapshots. The version 0.2 study adds AAPL and SPY thirty-level files. Signed sentinel values represent missing levels, and the direction on an execution refers to the resting order. [Sample files](https://php.lobsterdata.com/info/DataSamples.php) · [Schema](https://php.lobsterdata.com/info/DataStructure.php)
- **FI-2010.** Adamantios Ntakaris, Martin Magris, Juho Kanniainen, Moncef Gabbouj and Alexandros Iosifidis issued the normalized research dataset on June 1, 2017. Its Fairdata metadata declares CC BY 4.0. It spans ten trading days and five Finnish stocks. One anchored fold trains on day one and tests on day two. The original protocol expands training by one day in each of nine folds. Auction inclusion and three scaling methods define distinct releases. Rows 1–144 contain features and 145–149 contain outcome labels. The provider's codes for up, stationary and down are 1, 2 and 3. The uniform archive SHA-256 in the manifest is from the official catalog. We locally verified both first-fold z-score member CRCs and computed their SHA-256 digests after extracting from a bounded stream. Raw prices, stock identities per observation and explicit timestamps are not provided in those normalized matrices. [Dataset and license](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [Metadata](https://metax.fairdata.fi/v3/datasets/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [Research paper](https://doi.org/10.1002/for.2543) · [Author preprint](https://arxiv.org/abs/1705.03233)
- **Secondary candidates.** Databento offers historical tick data, Alpaca documents market-data and trading interfaces, and Coinbase documents exchange WebSocket channels. None supplies observations for this study. Treasury publishes daily interest-rate series suitable for a separate rate-provenance review. No economic observations or rate time series were ingested. [Databento](https://databento.com/tick-data) · [Alpaca](https://docs.alpaca.markets/) · [Coinbase](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels) · [Treasury](https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics)

## Reproducibility boundaries

The 128-frame public fixture can be regenerated with `python3 history/generate.py`. Its source, seed, integer scale, and checksum appear in the data manifest. The chart limits a window to 128 events, accepts at most 4,096 local snapshots and bounds input to 8 MiB. The supplied LOBSTER adapter consumes each ZIP member sequentially. ITCH reference memory is capped explicitly. Python local exports are intentionally bounded for browser use. The recorded feed sources have their own rights and remain outside public deployment archives.
