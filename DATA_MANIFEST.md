# Data provenance and distribution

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
