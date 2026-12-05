# Data provenance and distribution

## Market Dynamics Edition

Orbit recordings come from the original synthetic kernel, the local loopback gateway or explicitly labeled historical aggregates. The four additional Nasdaq prefix summaries contain counts and integrity results. No source order records are distributed. FI-2010 retains the original creators and CC BY 4.0 attribution. [Source rights and input hashes](orbit/research/sources.json) · [Research manifest](orbit/research/README.md) · [Recorded protocol timings](public/data/orbit-protocol.json)

| Source | Access, transformation and public scope |
|---|---|
| OFX | Original integer-price synthetic exchange instrument. Initial resting orders are seeded by session.js; all subsequent public queue blocks and fills derive from engine events. |
| Generated replay | A reproducible 128-frame educational book. Source, SHA-256 and regeneration command appear in [the historical manifest](history/manifest.json). |
| Nasdaq TotalView-ITCH | Bounded compressed 8 MiB prefix, pinned hash, 726,443 complete frames. Raw source, normalized events and historical local exports stay outside the distribution. |
| LOBSTER GOOG | One ten-level 2012-06-21 paired sample. Only aggregate validation findings and adapter code are published. Other ticker/depth combinations are documented as candidates. |
| FI-2010 | Licensed first-fold auction-inclusive z-score matrices, used locally. The public derivative is attributed aggregate evaluation data, including hashes, omitted transitions, confusion matrices and calibration. |
| Federal Reserve Board H.10 | Public-domain historical EUR/USD and GBP/USD observations from the Board's website, dates/values normalized and missing entries handled explicitly. No Board branding is reproduced. |
| Numerical fixtures and signals | Original synthetic depth, scenario outputs, fitted signal records and independent QuantLib cross-checks. Market observations, fitted results and hypothetical inputs are labeled separately. |
| Native and process timing | Recorded local hardware measurements. No brokerage accounts, personal activity or trading histories were used. |
| Model inference | Only cited, reproducible experiment outputs are packaged. Weights and private state are excluded. |

Exact URLs, licenses, extraction bytes, hashes, transformations and known coverage limits are in the [historical ledger](history/manifest.json), [validation report](history/README.md), [quant asset register](quant/PUBLIC_DATA.md), and [private evidence register](institution/evidence/README.md). Local imports stay within the browser. Forking displayed historical depth creates a hypothetical order at each price level. Any resulting fill is simulated.

The [v0.2 historical manifest](history/v02_sources.json) records the source objects and hashes for three Nasdaq prefixes and seven LOBSTER archives. Public outputs contain coverage counts, comparison totals and limitations. Raw feeds remain external. The [v0.2 quantitative study](quant/v02/REPORT.md) lists the ten normalized FI-2010 members, calendar assumptions, H.10 evidence and historical NYSE index vintage. [Updated quant asset register](quant/PUBLIC_DATA.md)
