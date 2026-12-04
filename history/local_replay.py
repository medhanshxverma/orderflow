"""Export a bounded local historical tape for the browser's private file selector."""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import zipfile
from lobster import process

ROOT = Path(__file__).resolve().parents[1]


def write(filename, instrument, source, frames):
    filename = filename.resolve()
    if filename == ROOT or ROOT in filename.parents:
        raise ValueError("historical output must be outside the project")
    if not frames:
        raise ValueError("no matching records")
    tape = dict(version=1, source=source, synthetic=False, instrument=instrument,
                priceScale=10000, timeUnit="ms since first selected event", frames=frames)
    encoded = json.dumps(tape, separators=(",", ":")).encode()
    if len(encoded) > 8_388_608:
        raise ValueError("tape exceeds browser budget, select fewer events")
    with filename.open("xb") as out:
        out.write(encoded)


def lobster_tape(archive, dest, offset, limit):
    with zipfile.ZipFile(archive) as z:
        name, = [n for n in z.namelist() if "_message_" in n and n.endswith(".csv")]
    symbol, date = Path(name).name.split("_")[:2]
    frames = []
    def append(index, event, book):
        if index < offset:
            return
        kind = ["","add","cancel","delete","execution","hidden","cross","halt"][event["type"]]
        t0 = frames[0]["sessionNs"] if frames else event["ns"]
        trade = None
        if kind in ("execution","hidden","cross") and event["price"] > 0 and event["quantity"] > 0:
            trade = {"price":event["price"],"quantity":event["quantity"]}
        frames.append(dict(**({"sourceSeconds": event["sourceSeconds"]} if "sourceSeconds" in event else {}),
                           index=len(frames), sourceRow=index+1, t=(event["ns"]-t0)/1e6, sessionNs=event["ns"], kind=kind,
                           side={1:"bid",-1:"ask"}.get(event["direction"]) if kind not in ("cross","halt") else None,
                           price=event["price"] if event["price"]>0 else None, quantity=event["quantity"], trade=trade,
                           orderRef=event["orderRef"] if event["orderRef"] != "0" else None,
                           bids=list(book["bids"].items()), asks=list(book["asks"].items())))
    process(archive, collect=append, limit=offset + limit)
    write(dest, symbol, "LOBSTER supplied aggregate snapshots, " + date + " (local import)", frames)


def itch_tape(binary, executable, symbol, dest, offset, limit):
    orders, levels, frames = {}, {"B":Counter(), "S":Counter()}, []
    observed = 0
    kinds = {"A":"add","F":"add","U":"replace","D":"delete","X":"cancel","E":"execution",
             "C":"execution","P":"hidden","Q":"cross","H":"state"}
    with subprocess.Popen([str(executable.resolve()),str(binary),"--events","--strict"],stdout=subprocess.PIPE,text=True) as parser:
        try:
            for line in parser.stdout:
                event = json.loads(line)
                k = event["type"]
                if event["stock"] != symbol or k not in kinds:
                    continue
                ref,side,qty,price=event["ref"],event["side"],event["quantity"],event["price"]
                if k in ("U","D","X","E","C"):
                    side, old_price, old_qty = orders[ref]
                    reduction = old_qty if k == "U" else qty
                    levels[side][old_price] -= reduction
                    if not levels[side][old_price]:
                        del levels[side][old_price]
                    if reduction == old_qty:
                        del orders[ref]
                    else:
                        orders[ref] = (side,old_price,old_qty-reduction)
                if k in ("A","F","U"):
                    orders[event["newRef"] if k=="U" else ref]=(side,price,qty)
                    levels[side][price] += qty
                observed += 1
                if observed <= offset:
                    continue
                t0 = frames[0]["sessionNs"] if frames else event["ns"]
                frames.append(dict(index=len(frames), sourceRow=event["sequence"],t=(event["ns"]-t0)/1e6,
                                   sessionNs=event["ns"], kind=kinds[k], side={"B":"bid","S":"ask"}.get(side),
                                   price=price or None, quantity=qty or None,
                                   orderRef=ref if ref!="0" else None, replacementRef=event["newRef"] if k=="U" else None,
                                   tradingState=event["state"] if k=="H" else None,
                                   trade={"price":price,"quantity":qty} if k in ("E","C","P","Q") else None,
                                   bids=sorted(levels["B"].items(),reverse=True)[:10], asks=sorted(levels["S"].items())[:10]))
                if len(frames) == limit:
                    break
            else:
                if parser.wait():
                    raise ValueError("ITCH decoder rejected the input")
        finally:
            if parser.poll() is None:
                parser.terminate()
            parser.stdout.close()
    write(dest,symbol,"Nasdaq ITCH reconstructed displayed depth, ten levels per side (local import)",frames)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("format", choices=("itch","lobster"))
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--decoder", type=Path)
    parser.add_argument("--symbol")
    parser.add_argument("--offset",type=int,default=0,help="Matching events to process before collecting frames")
    parser.add_argument("--limit",type=int,default=128)
    args = parser.parse_args()
    if not 1 <= args.limit <= 4096 or args.offset < 0:
        parser.error("limit must be 1 to 4096 and offset nonnegative")
    if args.format == "lobster":
        lobster_tape(args.input,args.output,args.offset,args.limit)
    else:
        if not args.decoder or not args.symbol:
            parser.error("ITCH requires --decoder and --symbol")
        itch_tape(args.input,args.decoder,args.symbol,args.output,args.offset,args.limit)
