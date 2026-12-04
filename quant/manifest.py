"""Build the quant-only public data ledger after measurements have been recorded."""
from pathlib import Path
from hashlib import sha256
import json

HERE=Path(__file__).resolve().parent
WEB=HERE.parent/"public/quant"
def make():
    fx=json.loads((WEB/"fx.json").read_text())
    fi=json.loads((WEB/"fi-study.json").read_text())
    notes={
        "fi-v02.json":("FI-2010 anonymized derived aggregates, CC BY 4.0","Dated day roles, input member hashes, label alignment, class-level decisions, aggregate probabilities and calibration summaries. Source attribution and exact transformation in v02/REPORT.md. No quotes or weights."),
        "execution-v02.json":("Public-domain Board H.10 plus original C++ synthetic experiments","36 aggregate FX configuration outcomes and nine aggregated passive queue scenarios. No private LOBSTER figures."),
        "fx-intervals-v02.json":("Board H.10 derived forecasts","Two lag-specific fits on pre-2021 info and pre-2023 residual calibration periods. Reports counts, widths and empirical coverage only."),
        "equity-v02.json":("Historical NYSE index study","Aggregated forecast errors and interval coverage on the revised 2021 index derived by William Goetzmann. Data made available through the International Center for Finance at Yale University. Original quotes and index series are excluded."),
        "fx.json":("Board of Governors H.10","Frozen daily EUR/USD fixes, ND rows removed, 2015-01-02 through 2024-12-31. Numeric values and dates. Attribution and Board public-domain notice below."),
        "gbp.json":("Board of Governors H.10","Frozen USD per GBP noon fixes. Numeric dates and values, 2015–24, missing entries removed. Board public-domain notice and source below."),
        "signals.json":("OrderFlow OLS estimates on Board H.10 EUR/USD","Locally fitted coefficients, per-delay error metrics and timestamped forecasts with feature cutoff dates. Twenty fixed execution lags. No external weights."),
        "fi-study.json":("FI-2010 derived aggregates","Training/test source SHA-256, counts, performance, calibration and aggregate batch inference timings. CC BY 4.0 attribution included. No quote rows or account records."),
        "studies.json":("H.10 and synthetic results","CPU pipeline using scikit-learn and PyTorch, seeded synthetic book fixture, Board FX data. Contains summary metrics, counts and small slices of recorded forecasts. No weights."),
        "verification.json":("Locally computed numerical evidence","Engine-generated synthetic scenario outcomes, hypothetical option outputs, aggregate error versus QuantLib, and H.10 modeled cost scenarios.")
    }
    rows=[]
    for path in sorted(WEB.iterdir()):
        if not path.is_file():continue
        origin,purpose=notes.get(path.name,("OrderFlow source","Original AI-assisted application code or styling. External libraries are development dependencies; source does not include their distributed implementation."))
        b=path.read_bytes()
        rows.append(f"| {path.name} | {len(b):,} | `{sha256(b).hexdigest()}` | {origin}. {purpose} |")
    text="""# Public quant asset ledger

Recorded from the distributable files following the 2026-12-04 run. All table paths are relative to `public/quant/`.

| Public file | Bytes | SHA-256 | Origin and exposure |
|---|---:|---|---|
"""+'\n'.join(rows)+f"""

## Source records

* The Board of Governors recorded both USD-per-EUR and USD-per-GBP series. Each series contains 2,498 frozen observations. OrderFlow transformed its HTML table to a JSON date/value series, retained {len(fx):,} positive observations and excluded missing entries. The source identifies its website information as public domain except where otherwise indicated. This is the Board table without its logos or site design. [EUR source](https://www.federalreserve.gov/releases/h10/hist/dat00_eu.htm) · [GBP source](https://www.federalreserve.gov/releases/h10/hist/dat00_uk.htm) · [H.10 release schedule](https://www.federalreserve.gov/releases/h10/hist/) · [Board notice](https://www.federalreserve.gov/disclaimer.htm)
* FI-2010 creators are Adamantios Ntakaris, Martin Magris, Juho Kanniainen, Moncef Gabbouj and Alexandros Iosifidis. Rights holder BigDataFinance. The official Fairdata record lists CC BY 4.0. Official auction-inclusive CF1 train hash `{fi['sha256']['Train']}`; test hash `{fi['sha256']['Test']}`. Modifications include extracting feature-change signs, deriving forward classes, dropping opposing quote directions and computing aggregate metrics. The raw matrices remain outside the repository. [Dataset](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [Attribution license](https://creativecommons.org/licenses/by/4.0/) · [Paper](https://doi.org/10.1002/for.2543)
* LOBSTER GOOG ten-level data were used only in a private local execution check. The public quant module contains adapter code. It includes zero LOBSTER input rows or LOBSTER-derived return tables. [Data samples](https://php.lobsterdata.com/info/DataSamples.php)
* Synthetic scenarios were generated from committed code, seeds and hypothetical instrument settings. Benchmark timings are recorded local observations. The numerical reference fixture in `quant/quantlib.json` was independently generated with QuantLib 1.44 and is outside the public web directory. No source matrices, research credentials, trade accounts, proprietary weights or brokerage records are needed to use the public section. [QuantLib](https://www.quantlib.org/)

For V2, the [research audit](v02/REPORT.md) and [ten source member hashes](v02/fi-members.json) extend the FI data scope beyond the preserved first-fold source. The independent [Yale ICF historical research series](https://som.yale.edu/centers/international-center-for-finance/data/historical-financial-research-data/new-york-exchange) is used locally; its monthly observations are excluded from the release.

Regenerate this inventory with `python3 quant/manifest.py` after changing quant assets.
"""
    (HERE/"PUBLIC_DATA.md").write_text(text)
if __name__=="__main__":make()
