"""Validate bounded ITCH checkpoints from raw frames, and compare layered LOBSTER tapes."""
from collections import Counter, defaultdict
from contextlib import contextmanager
import csv
import io
import json
from itertools import groupby
from pathlib import Path
import struct
import subprocess
import zipfile

from lobster import message

SYMBOLS = ("AAPL", "AMZN", "GOOG", "INTC", "MSFT", "SPY")
ADD = struct.Struct(">QcI8sI")
REPLACE = struct.Struct(">QQII")
REDUCE = struct.Struct(">QI")
U16 = struct.Struct(">H")
U64 = struct.Struct(">Q")


def levels(records):
    result = Counter()
    for (stock, side, price, shares) in records.values():
        result[stock, side, price] += shares
    return result


def compare_checkpoint(records, received, sequence, symbols, stats):
    if received["sequence"] != sequence:
        raise ValueError(f"checkpoint offset mismatch at frame {sequence}")
    native = {int(oid): (stock, side, price, shares) for stock, oid, side, price, shares in received["records"]}
    if len(native) != len(received["records"]):
        raise ValueError("duplicate reference in decoder checkpoint")
    counts = Counter()
    for oid in native.keys() | records.keys():
        record = records.get(oid) or native[oid]
        counts[record[0]] += 1
        stats["orderRecordMismatches"] += native.get(oid) != records.get(oid)
    for stock in symbols:
        stats["bySymbol"][stock]["orderRecordsCompared"] += counts[stock]
    a, b = levels(records), levels(native)
    keys = a.keys() | b.keys()
    for key in keys:
        stats["bySymbol"][key[0]]["depthCellsCompared"] += 1
        stats["depthCellMismatches"] += a[key] != b[key]
    stats["checkpoints"] += 1


def verify_itch(source, decoder, symbols=SYMBOLS):
    """A second field parser. Keep selected-source orders keyed by full order reference."""
    command = [str(Path(decoder).resolve()), str(source), "--strict"]
    for symbol in symbols:
        command.extend(("--check-symbol", symbol))
    records, locates = {}, {}
    first_minute = last_minute = None
    stats = {"frames": 0, "checkpoints": 0, "unmatchedSelectedReferences": 0,
             "orderRecordMismatches": 0, "depthCellMismatches": 0, "bySymbol": {s: Counter() for s in symbols}}
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as child, Path(source).open("rb") as raw:
        def compare_now():
            line = child.stdout.readline()
            if not line:
                raise ValueError(f"native checkpoint missing at frame {stats['frames']}")
            compare_checkpoint(records, json.loads(line), stats["frames"], symbols, stats)
        try:
            while header := raw.read(2):
                if len(header) != 2:
                    raise ValueError("incomplete frame header")
                size, = U16.unpack(header)
                body = raw.read(size)
                if size < 11 or size > 1024 or len(body) != size:
                    raise ValueError("invalid frame body")
                stats["frames"] += 1
                minute = int.from_bytes(body[5:11], "big") // 60_000_000_000
                if first_minute is None:
                    first_minute = minute
                last_minute = minute
                kind, locate = body[:1], U16.unpack_from(body, 1)[0]
                if kind == b"R":
                    symbol = body[11:19].decode("ascii").rstrip()
                    if symbol in symbols:
                        locates[locate] = symbol
                elif kind in (b"A", b"F"):
                    oid, side, qty, name, price = ADD.unpack_from(body, 11)
                    stock = name.decode("ascii").rstrip()
                    if stock in symbols:
                        if locates.get(locate) != stock or oid in records:
                            raise ValueError("invalid selected addition")
                        records[oid] = (stock, side.decode("ascii"), price, qty)
                        stats["bySymbol"][stock]["displayEvents"] += 1
                elif locate in locates and kind in (b"U", b"D", b"E", b"X", b"C"):
                    oid, = U64.unpack_from(body, 11)
                    if oid not in records:
                        stats["unmatchedSelectedReferences"] += 1
                    else:
                        stock, side, price, qty = records.pop(oid)
                        if stock != locates[locate]:
                            raise ValueError("selected order from different stock")
                        if kind == b"U":
                            _, replacement, new_qty, new_price = REPLACE.unpack_from(body, 11)
                            if replacement in records:
                                raise ValueError("duplicate replacement")
                            records[replacement] = (stock, side, new_price, new_qty)
                        elif kind != b"D":
                            _, removed = REDUCE.unpack_from(body, 11)
                            if not 0 < removed <= qty:
                                raise ValueError("invalid remaining displayed shares")
                            if qty != removed:
                                records[oid] = (stock, side, price, qty-removed)
                        stats["bySymbol"][stock]["displayEvents"] += 1
                if stats["frames"] % 8192 == 0:
                    compare_now()
            if stats["frames"] % 8192 or not stats["frames"]:
                compare_now()
            if child.stdout.readline() or child.wait():
                raise ValueError("unexpected native exit or extra checkpoint")
        finally:
            if child.poll() is None:
                child.terminate()
            child.stdout.close()
    def clock(value):
        return f"{value // 60:02d}:{value % 60:02d}" if value is not None else None
    stats["firstFrameMinuteET"] = clock(first_minute)
    stats["lastFrameMinuteET"] = clock(last_minute)
    return stats


@contextmanager
def top_ten_stream(archive):
    """Keep the final ten-level state at each normalized ns; preserve within-ns source order."""
    with zipfile.ZipFile(archive) as z:
        msg, = [m for m in z.namelist() if "_message_" in m and m.endswith(".csv")]
        with z.open(msg) as a, z.open(msg.replace("_message_", "_orderbook_")) as b:
            with io.TextIOWrapper(a) as ma, io.TextIOWrapper(b) as ob:
                rows = zip(csv.reader(ma),csv.reader(ob),strict=True)
                def states():
                    for ns, group in groupby(rows, key=lambda pair:message(pair[0])["ns"]):
                        last = None
                        for _,values in group:
                            last = tuple(map(int,values[:40]))
                        if len(last)!=40:
                            raise ValueError("expected at least ten levels")
                        yield ns,last
                yield states()


def compare_lobster_layers(ten, thirty):
    """As-of match ending states on a shared clock; raw prices never leave this function."""
    stats = Counter()
    with top_ten_stream(ten) as shallow, top_ten_stream(thirty) as deep:
        upcoming = next(shallow,None)
        active = None
        for ns, actual in deep:
            fresh = False
            while upcoming and upcoming[0] <= ns:
                if upcoming[0] < ns:
                    stats["earlierShallowInstantsConsumed"] += 1
                fresh = upcoming[0] == ns
                active = upcoming[1]
                upcoming = next(shallow,None)
            if active is None:
                stats["deepInstantsBeforeShallowStart"] += 1
                continue
            stats["alignedInstants" if fresh else "asOfInstants"] += 1
            stats["topTenStatesCompared"] += 1
            stats["stateMismatches"] += active != actual
    return dict(stats)
