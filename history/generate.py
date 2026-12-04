"""Create the redistribution-safe aggregate depth tape, with no imported prices."""
import json
import random
from pathlib import Path


def generate():
    rng = random.Random(2010)
    scale, tick = 10_000, 100
    anchor = 100 * scale
    book = {side: {anchor + (i + 1) * tick * sign: rng.randrange(4, 34) * 10 for i in range(7)}
            for side, sign in (("bid", -1), ("ask", 1))}
    frames = []
    t = 0
    for index in range(128):
        kind, side, price, qty, trade = "snapshot", None, None, None, None
        if index:
            t += 250
            side = rng.choice(("bid", "ask"))
            levels = book[side]
            prices = sorted(levels, reverse=side == "bid")
            op = rng.randrange(10)
            if op < 4 and len(prices) > 2:
                price = rng.choice(prices[:2])
                qty = min(levels[price], rng.randrange(1, 18) * 10)
                kind = "execution" if price == prices[0] and op < 3 else "cancel"
                levels[price] -= qty
                if not levels[price]:
                    del levels[price]
                if kind == "execution":
                    trade = {"price": price, "quantity": qty}
            else:
                sign = 1 if side == "bid" else -1
                other = book["ask" if side == "bid" else "bid"]
                opposite_best = min(other) if side == "bid" else max(other)
                improve = (opposite_best - prices[0]) * sign > tick
                price = prices[0] + sign * tick if improve and op == 9 else rng.choice(prices)
                qty = rng.randrange(1, 13) * 10
                kind = "add"
                levels[price] = levels.get(price, 0) + qty
        frames.append(dict(index=index, t=t, kind=kind, side=side, price=price, quantity=qty, trade=trade,
                           bids=sorted(book["bid"].items(), reverse=True), asks=sorted(book["ask"].items())))
    return dict(version=1, source="OrderFlow synthetic teaching fixture", synthetic=True, instrument="SIM",
                priceScale=scale, timeUnit="ms from synthetic session start", frames=frames)


if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "public/data/history.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(generate(), separators=(",", ":")) + "\n")
