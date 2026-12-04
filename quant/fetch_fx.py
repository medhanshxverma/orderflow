"""Refresh a bounded, public-domain Federal Reserve Board H.10 series."""
from datetime import datetime
from pathlib import Path
import json
import re
import subprocess

URL = "https://www.federalreserve.gov/releases/h10/hist/dat00_eu.htm"
OUTPUT = Path(__file__).resolve().parents[1] / "public/quant/fx.json"


def fetch(url=URL,output=OUTPUT):
    html = subprocess.check_output(["curl", "-fsSL", "--max-time", "30", "--max-filesize", "5000000", url], text=True)
    records = []
    for date, price in re.findall(
        r'<th[^>]*>\s*(\d{1,2}-[A-Z]{3}-\d{2})\s*</th>\s*<td[^>]*>\s*([0-9.]+)\s*</td>', html
    ):
        date = datetime.strptime(date, "%d-%b-%y").date().isoformat()
        if "2015" <= date < "2025":
            records.append([date, float(price)])
    if len(records) < 2400 or records != sorted(records) or len({r[0] for r in records}) != len(records):
        raise ValueError("Unexpected historical series; refusing to replace frozen observations")
    output.write_text(json.dumps(records, separators=(",", ":")) + "\n")
    print(len(records), records[0], records[-1])


if __name__ == "__main__":
    fetch()
    fetch(URL.replace("dat00_eu", "dat00_uk"), OUTPUT.with_name("gbp.json"))
