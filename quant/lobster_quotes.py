"""Convert a user-held paired LOBSTER sample to private top-of-book events."""
import argparse
import csv
import io
import json
from itertools import islice, zip_longest
from pathlib import Path
from zipfile import ZipFile

def convert(archive,dest,limit=5000):
    if not 16<=limit<=50000:
        raise ValueError("Choose 16–50,000 events")
    if dest.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Choose an output location outside the repository")
    with ZipFile(archive) as z:
        books=[name for name in z.namelist() if "orderbook_" in name and name.endswith(".csv")]
        if len(books)!=1: raise ValueError("Expected one paired message/orderbook file set")
        book=books[0];msg=book.replace("orderbook_","message_")
        with z.open(book) as b,z.open(msg) as m:
            rows=[]
            for i,(snap,message) in enumerate(islice(zip_longest(csv.reader(io.TextIOWrapper(b)),csv.reader(io.TextIOWrapper(m))),limit)):
                if snap is None or message is None: raise ValueError("Mismatched row count")
                ask,aq,bid,bq=map(int,snap[:4])
                if min(aq,bq)<=0 or bid<=0 or ask>=9999999999 or ask<bid: continue
                rows.append(dict(seq=i+1,time=message[0],bid=bid/10000,ask=ask/10000,bidSize=bq,askSize=aq))
    dest.write_text(json.dumps(rows,separators=(",",":")))
    print(f"Wrote {len(rows)} private quote events")
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("archive",type=Path);p.add_argument("dest",type=Path)
    p.add_argument("--limit",type=int,default=5000)
    args=p.parse_args();convert(args.archive,args.dest,args.limit)
