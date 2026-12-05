# Worked solutions for Orbit research

Read the [exercises](CURRICULUM.md) first. These are worked examples and suggested implementation designs. Run the blocks independently from the repository root. For the JavaScript snippets, start Node with its module input mode.

## 1. Pair the branches by seed

The intervention reduced parent fills in all eight observed pairs. Price-time priority gives a deterministic execution order for one input stream. Across branches, a smaller or later quote can change participants' subsequent submissions. Spread and shortfall changes actually changed sign across seeds.

~~~python
import json
from pathlib import Path
rows = json.loads(Path("public/data/orbit-research-parallel.json").read_text())["rows"]
def arm(name):
    items = [(r["seed"], r) for r in rows if r["arm"] == name]
    assert len(items) == len(dict(items))
    return dict(items)
a, b = arm("control"), arm("change")
assert a.keys() == b.keys()
delta = [b[s]["filled"] - a[s]["filled"] for s in sorted(a)]
assert delta == [-9, -2, -16, -9, -3, -1, -8, -5]
print(sum(delta) / len(delta), min(delta), max(delta))
~~~

The mean was −6.625 shares and the observed range was −16 to −1. Averaging a per-event fill indicator would weight active branches more heavily. Events in a branch share a book and respond to earlier events. The eight seeded comparisons are the replications.

At four shares per quote, increasing lag from 1 to 12 ms moved mean completion from 93.4375% to 70.625%, a decrease of 22.8125 points. At 16 shares it moved from 97.5% to 94.375%, a decrease of 3.125 points. The matrix sets maker size before initial auction submissions. The step-zero checkpoint already contains orders submitted under the original configuration. Changing future maker size there preserves those submissions. [Measured matrix](../../public/data/orbit-research-matrix.json) · [Branch creation](../../public/orbit/research-run.mjs)

## 2. Evaluate the typed graph

The imbalance is (9−1)/(9+1) = 0.8. The default threshold is 0.18. The inventory cap allows 160−158 = 2 more shares and the IOC child limit is three. The decision is a buy for two. With gain −1, the transformed signal is −0.8 and the agent may sell three of its 158 shares. A locked quote produces a hold. At a threshold exactly equal to 0.8, the strict comparison also produces a hold.

~~~js
import { DEFAULT_GRAPH, evaluateGraph, makeNode, validateGraph } from './public/orbit/research-graph.mjs'
const observation = { bid:100, ask:101, bidSize:9, askSize:1, inventory:158 }
const graph = structuredClone(DEFAULT_GRAPH)
console.log(evaluateGraph(graph, observation))
const gain = makeNode('gain','n9')
gain.params.factor = -1
graph.nodes.push(gain)
graph.edges.splice(1, 1, ['n2','n9'], ['n9','n3'])
console.log(evaluateGraph(validateGraph(graph), observation))
~~~

In the recorded seed-19 default graph, event e546 took a decision at 139 simulated ms using an observed view stamped 127 ms. The signal was approximately −0.455, and the decision was to sell three. Inspect reservation, venue, price and IOC expiry evidence before inferring a fill. The run ended at 137 shares from an initial 140, with three shares executed. [Decision records](../../public/data/orbit-research-workbench.json)

A disconnected two-node gain cycle can leave every local input and output compatible and the edge count correct. Following outgoing edges from the market source reaches the report without visiting those two gains. The validator enforces full reachability and one bounded path. A rolling feature would need a three-element buffer per participant and market input, an update policy for duplicates, and an ordering key. Include the buffer and last consumed delivery ID in snapshots. Two runs with identical delivered inputs and different unseen venue states should yield identical decisions until their delivered histories diverge. [Interpreter and validator](../../public/orbit/research-graph.mjs)

## 3. Value an incomplete execution

~~~python
import json
from pathlib import Path
data = json.loads(Path("public/data/orbit-research-arenaThin.json").read_text())
r = next(x for x in data["rows"] if x["seed"] == 19 and x["policy"] == "POV")
fills = [x for x in r["children"] if x["type"] == "trade"]
q = sum(f["qty"] for f in fills)
gross = sum(f["qty"] * f["price"] for f in fills)
fees = sum(f["fee"] for f in fills)
assert (q, gross, fees) == (29, 29_005_200, 6_322)
assert sum(r["venueAllocation"].values()) == q
opportunity = (r["quantity"] - q) * (r["terminalPrice"] - r["arrivalPrice"])
cost = gross - q * r["arrivalPrice"] + fees + opportunity
bps = 10_000 * cost / (r["quantity"] * r["arrivalPrice"])
print(cost / 10_000, bps)
remaining, previous, area = r["quantity"], r["arrivalTime"], 0
for fill in fills:
    area += remaining * (fill["time"] - previous)
    remaining -= fill["qty"]
    previous = fill["time"]
area += remaining * (r["deadline"] - previous)
assert area == r["unfilledShareMs"]
print(area / (r["deadline"] - r["arrivalTime"]))
~~~

The parent bought 29 of 40 shares. Gross notional was $2,900.52. The filled shares cost $0.52 more than their $100 arrival benchmark. Add $0.6322 fees and the remaining eleven shares' opportunity term of 11 × ($99.98 − $100) = −$0.22. Shortfall is **$0.9322 or 2.3305 bp** of $4,000. Holding the deadline mark at $100 would make shortfall $1.1522 or 2.8805 bp.

A lower terminal mark makes the remaining buy cheaper at that valuation. Executable depth for eleven shares remains unknown. With zero fills, the filled-cost term vanishes and the full parent remains exposed to the mark change. Average fill price and time to full completion are undefined for an unexecuted parent. The recorded partial fill left an average of 28.0305 shares exposed over the 328 ms interval. Two same-time fills have a zero-width interval between them. [Cost definitions](../../public/orbit/research-metrics.mjs) · [Deadline handling](../../public/orbit/kernel.mjs)

## 4. Separate weighting from evidence quality

~~~python
import json
from pathlib import Path
from statistics import mean
base = Path("public/data")
fi = json.loads((base / "orbit-research-fi.json").read_text())
orbit = json.loads((base / "orbit-research-realism.json").read_text())["rows"]
for group in ([fi["days"][str(d)] for d in fi["evaluationDays"]],
              [r["quoteProperties"] for r in orbit]):
    ratios = [r["bothUnchanged"] / r["transitions"] for r in group if r["transitions"]]
    pooled = sum(r["bothUnchanged"] for r in group) / sum(r["transitions"] for r in group)
    print(round(100 * mean(ratios), 2), round(100 * pooled, 2))
~~~

Equal day weights give 79.40% for FI-2010. Pooling produces 159,653 / 200,269 = 79.72%. Equal seed weights give 79.44% for Orbit, versus 74 / 92 = 80.43% pooled. At the longer stride only seed 37 contributed a pair. Both quotes changed together on that transition, producing 100% same-direction and 0% both unchanged. Seven seeds had no estimate at this stride. Filling missing estimates with zero would change the estimand.

For the invented sequence, the second observation repeats the first. The missing ask clears the predecessor. The fourth observation starts a new eligible segment, and both prices increase on the fifth. There are two eligible transitions, one both unchanged and one co-directional. FI-2010's matrices lack reliable per-column stock IDs and timestamps. A follow-up would need permitted quote records with stock IDs and event ordering, a common sampling rule and reserved evaluation sessions. One possible criterion would reject calibration if the simulated statistic lies outside a prespecified tolerance band on more than half the evaluation sessions. Fix the band using development data and justify a minimum sample size before evaluation. [Study limits](REALISM.md) · [Sampling code](../../public/orbit/research-metrics.mjs)

## 5. Recover observation continuity and respect source boundaries

The first five lines produce one gap, one duplicate, one accepted level update, one ignored level update and two accepted snapshots. The book becomes coherent again at sequence 5.

~~~js
import { inspectFeed } from './public/orbit/research-feed.mjs'
const snapshot = {type:'snapshot', bids:[[100,4]], asks:[[101,5]]}
const level = {type:'level', side:'bid', price:100, quantity:3}
const frames = [[1,1001,snapshot],[2,1002,level],[2,1002,level],[4,1004,level],
                [5,1005,snapshot],[6,1003,level],[7,1007,snapshot]]
const lines = frames.map(([sequence,utcMs,record]) => JSON.stringify({
  version:1, mode:'observed', instrument:'EDU', sequence, utcMs, ...record
})).join('\n')
const r = inspectFeed(lines, 2000)
console.log(r.gaps, r.duplicates, r.clockRegressions, r.ignored, r.updates, r.snapshots)
~~~

The extended example prints 1, 1, 1, 2, 1, 3 in order. The sequence-6 clock regression invalidates its update. Sequence 7 supplies a fresh snapshot. UTC age requires a known timestamp convention and local clock. A recent frame cannot supply a missing level by itself.

On 2019-10-30 the private Nasdaq prefix spanned source minutes 03:02–04:10 ET and contained 729,902 complete frames. At 90 checkpoints the ten-symbol comparison checked 7,352 order records and 6,648 aggregate cells. Two decoders consuming the same feed can agree on displayed quantities while a hidden order exists at the venue. A temporary decoder divergence that reverses between checkpoints could also escape the comparison. The published artifacts contain counts, coverage and hashes. The raw prefix and per-ID records remain private. FI-2010 aggregates require attribution and transformation disclosure under the normalized dataset license. Original synthetic evidence can include seeds, graph, units, event IDs and results. [Data sources](sources.json) · [FI attribution](REALISM.md) · [Private-feed scope](HISTORY.md)

## 6. Audit a reproduction

Run the replay command in the [curriculum](CURRICULUM.md), then compare its scientific inputs and rows.

~~~python
import json
from pathlib import Path
archive = json.loads(Path("public/data/orbit-research-arena.json").read_text())
repeat = json.loads(Path("/tmp/orbit-arena-replay.json").read_text())
assert repeat["kind"] == archive["kind"] == "arena"
assert repeat["seeds"] == archive["seeds"]
assert repeat["baseline"] == archive["baseline"]
assert repeat["rows"] == archive["rows"]
print(len(repeat["rows"]), "matched policy-seed runs")
~~~

The archived Arena contains 40 rows. Rendering speed changes how often a user sees state. Scheduler order, simulated timestamps, fill quantities and ledger totals are the replay targets. Wall-clock duration measures host work and can change across machines. Historical UTC identifies a source observation and has no calendar correspondence to a synthetic session's 139 ms event.

A valid new seed requests different stochastic inputs and can produce different results under the same scenario. An unknown matrix axis, repeated axes or a checkpoint whose state disagrees with its digest should fail validation. Changing an intervention changes the research question. Record that change explicitly. [Request validation](../../public/orbit/research-run.mjs) · [Executable checks](test-runs.mjs)

**Example notebook entry.** I asked whether reducing future maker size after the initial auction submissions lowers TWAP completion. Eight seeded Opening Bell checkpoints created paired runs. The control kept 16 shares per recurring quote and the intervention used four. I measured intervention minus control shares filled out of a 40-share parent. The mean difference was −6.625 shares, ranging from −16 to −1. Shortfall differences crossed zero, and each synthetic pair shares a pre-intervention origin. [Recorded evidence](../../public/data/orbit-research-parallel.json)
