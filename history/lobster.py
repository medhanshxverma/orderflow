"""Stream a LOBSTER sample ZIP. Validate overlapping visible depth transitions."""
import argparse
import csv
import io
import json
import zipfile
from collections import Counter
from decimal import Decimal, InvalidOperation
from itertools import zip_longest

EMPTY = 9_999_999_999


def depth(fields, levels):
    if len(fields) != 4 * levels:
        raise ValueError("wrong orderbook row width")
    book = {"asks": {}, "bids": {}}
    for j, side in enumerate(book):
        levels_seen = book[side]
        ended = False
        for k in range(2 * j, len(fields), 4):
            price, qty = map(int, fields[k:k + 2])
            if price == (EMPTY if side == "asks" else -EMPTY) and qty == 0:
                ended = True
                continue
            if ended or price == EMPTY or price <= 0 or qty <= 0:
                raise ValueError("invalid populated level or empty sentinel")
            if levels_seen:
                prior = next(reversed(levels_seen))
                if (side == "asks" and price <= prior) or (side == "bids" and price >= prior):
                    raise ValueError("levels out of order")
            levels_seen[price] = qty
    return book


def message(fields):
    if len(fields) != 6:
        raise ValueError("wrong message row width")
    try:
        seconds = Decimal(fields[0])
    except InvalidOperation as exc:
        raise ValueError("invalid seconds after midnight") from exc
    if not seconds.is_finite() or not 0 <= seconds < 86400:
        raise ValueError("invalid seconds after midnight")
    ns = seconds * 1_000_000_000
    nominal = ns.to_integral_value()
    # A few source CSV fields lie within 0.004 ns of a nominal integer timestamp.
    # Keep their exact original text while adapting to the integer-ns replay clock.
    if abs(ns - nominal) > Decimal("0.01") or nominal >= 86_400_000_000_000:
        raise ValueError("timestamp outside documented nanosecond import tolerance")
    kind, ref, qty, price, direction = map(int, fields[1:])
    if kind not in range(1, 8) or (kind in range(1, 6) and (qty <= 0 or price <= 0 or direction not in (-1, 1))):
        raise ValueError("invalid message fields")
    exact_source = {"sourceSeconds": fields[0]} if nominal != ns else {}
    return {**exact_source, "ns": int(nominal), "type": kind, "orderRef": str(ref), "quantity": qty, "price": price, "direction": direction}


def visible(book, side, price, levels):
    if len(book) < levels:
        return True
    boundary = next(reversed(book))
    return price <= boundary if side == "asks" else price >= boundary


def compare(previous, current, event, levels):
    """Check quantities where each of the two truncated views supplies a bound."""
    if event["type"] in (6, 7):
        return 0, 0  # auction cleanup and administrative events are outside this contract
    changed = "bids" if event["direction"] == 1 else "asks"
    delta = {1: 1, 2: -1, 3: -1, 4: -1, 5: 0}[event["type"]] * event["quantity"]
    checks = mismatches = 0
    for side in ("asks", "bids"):
        old, new = previous[side], current[side]
        prices = old.keys() | new.keys()
        if side == changed:
            prices.add(event["price"])
        for price in prices:
            if not (visible(old, side, price, levels) and visible(new, side, price, levels)):
                continue
            expected = old.get(price, 0) + (delta if side == changed and price == event["price"] else 0)
            mismatches += expected != new.get(price, 0)
            checks += 1
    return checks, mismatches


def process(archive, emit=False, collect=None, limit=None):
    with zipfile.ZipFile(archive) as z:
        names = [n for n in z.namelist() if "_message_" in n and n.endswith(".csv")]
        if len(names) != 1:
            raise ValueError("expected exactly one message/snapshot pair")
        m = names[0]
        levels = int(m.rsplit("_", 1)[-1][:-4])
        if not 1 <= levels <= 1000:
            raise ValueError("unsupported depth")
        prior = None
        last_time = -1
        stats = Counter()
        kinds = Counter()
        with z.open(m) as messages, z.open(m.replace("_message_", "_orderbook_")) as books:
            with io.TextIOWrapper(messages) as text_msg, io.TextIOWrapper(books) as text_book:
                for index, (a, b) in enumerate(zip_longest(csv.reader(text_msg), csv.reader(text_book))):
                    if a is None or b is None:
                        raise ValueError(f"unpaired row {index + 1}")
                    event, book = message(a), depth(b, levels)
                    if "sourceSeconds" in event:
                        stats["subNanosecondSourceRows"] += 1
                    if event["ns"] < last_time:
                        raise ValueError(f"backwards timestamp at row {index + 1}")
                    if prior is not None:
                        checks, mismatches = compare(prior, book, event, levels)
                        stats["eligibleLevels"] += checks
                        stats["levelMismatches"] += mismatches
                        stats["rowsWithMismatch"] += bool(mismatches)
                    if collect is not None:
                        collect(index, event, book)
                    if emit:
                        print(json.dumps(dict(sequence=index + 1, event=event, bids=list(book["bids"].items()), asks=list(book["asks"].items()))))
                    stats["rows"] += 1
                    kinds[event["type"]] += 1
                    prior, last_time = book, event["ns"]
                    if limit is not None and index + 1 >= limit:
                        break
        return {**stats, "levelsPerSide": levels, "messageCounts": dict(kinds)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--events", action="store_true", help="Write local NDJSON, one supplied post-event snapshot per line")
    args = parser.parse_args()
    result = process(args.archive, args.events)
    if not args.events:
        print(json.dumps(result))
