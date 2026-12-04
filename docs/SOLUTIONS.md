# Worked solutions for the five assignments

These are small, independently runnable teaching examples. Use them to compare invariants with your own implementation after attempting the assignments in the [study guide](../STUDY_GUIDE.md). Examples 1–4 run in Python 3.10+. The final driver compiles against the repository headers.

## 1. A flat-list price-time matcher

Give each admitted order a unique ID and a strictly increasing arrival number. The price of the incoming limit determines eligibility. The maker determines the execution price. The independent list scan makes the ranking easy to audit with a tiny fixture.

```python
from dataclasses import dataclass

@dataclass
class Resting:
    oid: int
    side: str
    cents: int
    left: int
    seq: int

class TinyBook:
    def __init__(self):
        self.orders = []
        self.seen = set()
        self.sequence = 0

    def submit(self, oid, side, qty, cents=None):
        if type(oid) is not int or oid <= 0 or oid in self.seen:
            raise ValueError("invalid or reused order ID")
        if side not in ("buy", "sell") or type(qty) is not int or qty <= 0:
            raise ValueError("invalid side or quantity")
        if cents is not None and (type(cents) is not int or cents <= 0):
            raise ValueError("invalid limit price")
        self.seen.add(oid)
        self.sequence += 1
        fills = []
        while qty:
            makers = [o for o in self.orders if o.side != side and
                      (cents is None or (o.cents <= cents if side == "buy" else o.cents >= cents))]
            if not makers:
                break
            maker = min(makers, key=lambda o: (o.cents if side == "buy" else -o.cents, o.seq))
            size = min(qty, maker.left)
            fills.append((maker.oid, maker.cents, size))
            qty -= size
            maker.left -= size
            if maker.left == 0:
                self.orders.remove(maker)
        if qty and cents is not None:
            self.orders.append(Resting(oid, side, cents, qty, self.sequence))
        return fills

book = TinyBook()
book.submit(1, "sell", 5, 101)
book.submit(2, "sell", 3, 100)
book.submit(3, "sell", 4, 100)
assert book.submit(4, "buy", 5, 101) == [(2, 100, 3), (3, 100, 2)]
assert [(o.oid, o.left) for o in book.orders] == [(1, 5), (3, 2)]
assert book.submit(5, "buy", 99) == [(3, 100, 2), (1, 101, 5)]
assert book.orders == []
try:
    book.submit(2, "sell", 1, 100)
except ValueError:
    pass
else:
    raise AssertionError("terminal ID was reused")
```

The scan can visit N orders for each execution. Python's linear removal also costs O(N). Compare your scan with the [C++ oracle](../engine/reference.hpp) and add IOC, then FOK as separate steps. FOK needs a preflight sum over eligible liquidity before the first mutation.

## 2. European call and put

Under the model, one can value the call and obtain the put from parity. Use the complementary error function for the normal CDF in this example. Positive time and nonzero volatility are preconditions for computing d₁.

```python
from math import erfc, exp, isfinite, log, sqrt

def european(kind, spot, strike, years, rate, yield_rate, volatility):
    args = (spot, strike, years, rate, yield_rate, volatility)
    if not all(isfinite(x) for x in args) or kind not in ("call", "put"):
        raise ValueError("invalid input")
    if min(spot, strike) <= 0 or min(years, volatility) < 0:
        raise ValueError("invalid model domain")
    prepaid_spot = spot * exp(-yield_rate * years)
    discounted_strike = strike * exp(-rate * years)
    if years == 0 or volatility == 0:
        forward_value = prepaid_spot - discounted_strike
        return max(0, forward_value if kind == "call" else -forward_value)
    sigma_t = volatility * sqrt(years)
    d1 = (log(spot/strike) + (rate-yield_rate+volatility**2/2)*years)/sigma_t
    d2 = d1-sigma_t
    phi = lambda x: erfc(-x/sqrt(2))/2
    if kind == "call":
        return prepaid_spot*phi(d1) - discounted_strike*phi(d2)
    return discounted_strike*phi(-d2) - prepaid_spot*phi(-d1)

params = (100, 100, 1, .05, 0, .2)
call, put = (european(kind,*params) for kind in ("call","put"))
assert abs(call - 10.45058357) < 1e-7
assert abs(call-put-(100-100*exp(-.05))) < 1e-8
assert european("put", 92, 100, 0, .03, 0, .2) == 8
assert abs(european("call", *params[:-1], 0) - (100-100*exp(-.05))) < 1e-8
```

The JS implementation uses an approximate CDF and provides Greeks, volatility inversion, lattice methods and seeded paths. A small difference in the eighth decimal place between these examples is expected. Compare the independently generated [QuantLib references](../quant/quantlib.json) and [validation suite](../quant/verify.mjs).

## 3. A chronological forecasting baseline

Decide at snapshot i. Define the response by the sign of the future change from i to i+h. Fit only labels whose **endpoint** is strictly before split s. Use every eligible test observation even when the stationary prediction is wrong. Smoothing avoids zero estimated class probabilities.

```python
from collections import Counter

def direction(change):
    return (change > 0) - (change < 0)

def evaluate(prices, split, horizon):
    if horizon < 1 or split <= horizon or split+horizon >= len(prices):
        raise ValueError("insufficient chronological observations")
    labels = [direction(prices[i+horizon]-prices[i]) for i in range(len(prices)-horizon)]
    train = labels[:split-horizon]
    test = labels[split:]
    counts = Counter(train)
    probs = {k:(counts[k]+1)/(len(train)+3) for k in (-1,0,1)}
    predicted = max((0,-1,1), key=lambda k: probs[k])
    recall = {k: sum(y == predicted == k for y in test)/test.count(k)
              if k in test else None for k in (-1,0,1)}
    brier = sum(sum((probs[k]-int(y==k))**2 for k in probs) for y in test)/len(test)
    return probs, recall, brier

path = [100,100,101,100,100,100,100,100,99,100,101,101]
probs, recall, loss = evaluate(path, 7, 1)
assert probs[0] > probs[1] and probs[0] > probs[-1]
assert recall == {-1:0, 0:1, 1:0}
altered_future = path[:7] + [200,180,160,140,120]
assert evaluate(altered_future, 7, 1)[0] == probs
assert 0 <= loss <= 2
```

At horizon one, the label for i=s−1 needs price s and is excluded. At horizon two, exclude i=s−2 as well. A learned model with a sequence window needs a boundary policy for the input as well as the outcome. Expected case labels, confusion counts and calibration should all use the same eligible rows. Compare with the [actual FI protocol](../quant/fi_study.py).

## 4. A deterministic journal with retry receipts

This smaller ledger uses integer credits so that the replay mechanics are visible. It saves a command prefix and its checksum and rebuilds both balance and receipt state. A digest detects accidental corruption. An attacker who can rewrite both data and digest would need a separate trust boundary.

```python
import hashlib
import json

def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()

class Journal:
    def __init__(self):
        self.balance = 0
        self.receipts = {}
        self.tape = []

    def apply(self, cid, delta):
        if type(cid) is not int or cid <= 0 or type(delta) is not int:
            raise ValueError("invalid command")
        if cid in self.receipts:
            prior, value = self.receipts[cid]
            if delta != prior:
                raise ValueError("conflicting retry")
            return value
        self.balance += delta
        self.receipts[cid] = delta, self.balance
        self.tape.append([cid, delta])
        return self.balance

    def snapshot(self):
        body = {"version":1, "commands":[row.copy() for row in self.tape]}
        return {"body":body,"sha256":hashlib.sha256(canonical(body)).hexdigest()}

    @classmethod
    def restore(cls, snapshot):
        body = snapshot["body"]
        if body["version"] != 1 or hashlib.sha256(canonical(body)).hexdigest() != snapshot["sha256"]:
            raise ValueError("unrecognized or damaged snapshot")
        restored = cls()
        for cid, delta in body["commands"]:
            restored.apply(cid, delta)
        return restored

j = Journal()
assert j.apply(9, 30) == 30
assert j.apply(10, -7) == 23
a = Journal.restore(j.snapshot())
b = Journal.restore(j.snapshot())
assert a.receipts == b.receipts == j.receipts
assert a.apply(9, 30) == 30 and a.balance == 23 and len(a.tape) == 2
for failure in ("conflict", "corruption"):
    try:
        if failure == "conflict":
            a.apply(9, 31)
        else:
            damaged = j.snapshot()
            damaged["body"]["commands"][0][1] = 31
            Journal.restore(damaged)
    except ValueError:
        pass
    else:
        raise AssertionError(failure)
```

Restoring only the balance would lose the retry dispositions. With durable I/O, persist the new result and affected state atomically before acknowledgment. The project adds per-symbol generations, ordered commit records and replay verification in the [cluster laboratory](../institution/cluster/lab.py).

## 5. Time a cancellation-heavy C++ workload

Save this code outside the repository as `cancel.cpp`. From the repository root compile it with `c++ -std=c++20 -O2 -I . /path/to/cancel.cpp -o /tmp/of-cancel`. Run it and record the compiler, CPU, build flags and working tree revision. Each trial admits 1,500 orders at one price, then times their shuffled cancellations. Both layouts receive the same per-trial permutation. Setup, parsing and printing occur outside the timed section.

```cpp
#include "engine/pool.hpp"
#include <algorithm>
#include <chrono>
#include <iostream>
#include <numeric>
#include <random>
#include <stdexcept>
#include <vector>

template<class Index>
double cancel_trial(const std::vector<int>& ids) {
    of::Book<Index> book;
    const int n = static_cast<int>(ids.size());
    for (int id = 1; id <= n; ++id) {
        auto accepted = book.submit({id, of::Limit, id, 0, 10000, 8, of::GTC, 0});
        if (accepted.result != of::Ok) throw std::runtime_error("setup failed");
    }
    int verified = 0;
    auto begin = std::chrono::steady_clock::now();
    for (int i = 0; i < n; ++i) {
        auto response = book.submit({n+i+1, of::Cancel, ids[i], 0, 0, 0, of::GTC, 0});
        if (response.result == of::Ok && response.events.size() == 1 &&
            response.events[0].action == of::Cancelled && response.events[0].id == ids[i]) {
            ++verified;
        }
    }
    auto end = std::chrono::steady_clock::now();
    if (verified != n) throw std::runtime_error("cancellation mismatch");
    for (const auto& o : book.state())
        if (o.remaining) throw std::runtime_error("remaining liquidity");
    return std::chrono::duration<double,std::nano>(end-begin).count() / n;
}

int main() {
    std::vector<int> ids(1500);
    std::iota(ids.begin(), ids.end(), 1);
    cancel_trial<of::ListIndex>(ids);
    cancel_trial<of::PoolIndex>(ids);
    std::cout << "trial,list_ns_per_cancel,pool_ns_per_cancel\n";
    for (int trial = 0; trial < 5; ++trial) {
        std::iota(ids.begin(), ids.end(), 1);
        std::mt19937 rng(42+trial);
        std::shuffle(ids.begin(), ids.end(), rng);
        double list, pool;
        if (trial % 2 == 0) {
            list = cancel_trial<of::ListIndex>(ids);
            pool = cancel_trial<of::PoolIndex>(ids);
        } else {
            pool = cancel_trial<of::PoolIndex>(ids);
            list = cancel_trial<of::ListIndex>(ids);
        }
        std::cout << trial << ',' << list << ',' << pool << '\n';
    }
}
```

The timed interval includes receipt creation, event emission and validation of the returned cancel. Throughput equals 10⁹ divided by the mean nanoseconds per cancel. This exercise cancels an already deep queue. The published [benchmark](../tests/benchmark.cpp) uses a different cancellation workload that alternates placement with cancel, times both command classes, and reports 1,000-command batches. Give these workloads separate names when comparing measurements.
