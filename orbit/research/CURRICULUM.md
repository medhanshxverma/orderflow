# Learning to test an artificial market

Start with a claim you can disprove. “Thinner maker quotes reduce fills in all eight recorded branches” specifies an intervention, a unit of replication and an observable result. The six labs use the project's recorded evidence, so you can complete them without credentials, a feed subscription or a running service.

Run commands from the repository root. Python 3 reads the evidence. Node 22+ runs the C++/WASM experiments. The optional DOM check uses the installed development dependencies. Record a prediction in a scratch notebook before opening the [worked solutions](SOLUTIONS.md).

## 1. Fork one market and measure a paired effect

~~~
seed 19 → checkpoint and pending auction orders
                     ├── control: recurring maker size 16 → filled shares A
                     └── change:  recurring maker size  4 → filled shares B
                                                 one observation = B − A
~~~

1. Predict whether every branch should have fewer fills, a wider spread and greater shortfall. Which of those predictions follows from the matching contract alone?
2. Join control and intervention rows by seed. Compute all eight differences in filled shares, their mean and their range. Reverse the intervention row order. Your results should survive the reorder.
3. Calculate the mean completion effect of raising latency from 1 to 12 ms at quote sizes 4 and 16 in the matrix. Report changes in percentage points. Why does changing initial liquidity in the matrix address a different question from branching at scheduler step zero?
4. Implement a check that rejects a missing or duplicate seed before calculating a difference. Explain why a t-test on thousands of events from one branch would use the wrong unit of replication.

Trace the shared checkpoint, pending orders and branch call in the [runner](../../public/orbit/research-run.mjs). Read the two recorded experiments in [paired branches](../../public/data/orbit-research-parallel.json) and [matrix cells](../../public/data/orbit-research-matrix.json).

## 2. Turn a strategy drawing into a constrained program

~~~
delivered quote → imbalance → [gain] → threshold → inventory cap → IOC size
                                                                    ↓
                                      report ← evaluation ← resulting ledger
~~~

1. Use a bid of 100, ask of 101, bid size 9, ask size 1 and delivered inventory 158. Predict the default graph's signal, action and quantity. Repeat with a gain of −1, an ask equal to the bid, and a threshold of 0.8 separately.
2. In Strategy Workbench add a gain node between imbalance and threshold. Validate and run. Find a decision with its event ID, observed quote time and decision time. Explain how an IOC intent can result in fewer executed shares.
3. Debug a graph with its expected total edge count but two gain nodes connected only to each other. Which local edge checks could pass? Which global invariant must fail?
4. Design a node that averages the last three delivered imbalances. Identify who would own its history, what a checkpoint must preserve and how a test could detect access to an undelivered quote. The shipped interpreter has a fixed node vocabulary.

Read [graph validation and evaluation](../../public/orbit/research-graph.mjs), [agent delivery and execution](../../public/orbit/kernel.mjs) and the [regression witnesses](test-helpers.mjs).

## 3. Reconcile a partially executed parent

1. Select thin liquidity, seed 19, policy POV. Reconstruct filled shares, gross notional and fees from the child trade events alone. Check these against the parent and summed venue allocations.
2. Derive the shortfall in dollars and basis points, including the residual. How would the result change if the deadline mark equaled the arrival price?
3. Calculate the opportunity cost of the unfilled shares at the actual deadline mark. Explain its sign and why a parent with no fills can still have implementation shortfall.
4. Implement an independent calculation of average exposed shares by integrating unfilled quantity through the child trade times. At two same-time fills, which interval should be counted between them?

Read the [thin-condition traces](../../public/data/orbit-research-arenaThin.json), [cost calculation](../../public/orbit/research-metrics.mjs) and [execution study](EXECUTION.md). Price and cash fields use integer ten-thousandths of USD. Quantity is shares and times are simulated milliseconds.

## 4. Challenge a market-realism claim

1. Specify two estimands for quote persistence. In one, choose a day or seed uniformly and then a transition within it. In the other, choose one transition uniformly across the pool. Compute both from the recorded counts.
2. Count usable two-sided transitions at the default and tenth-command sampling strides. How many seeds inform the latter proportion? Why can a close mean coexist with weak evidence?
3. Trace the invented bid/ask pairs (100,102), (100,102), (100,missing), (101,103), (102,104). Compute eligible transitions, both-unchanged pairs and same-direction pairs.
4. Design a follow-up with comparable event clocks and trusted symbol boundaries. Declare a development/evaluation split and rejection criterion before inspecting another sample. Identify any required rights and metadata.

Use the [FI-2010 attributed aggregates](../../public/data/orbit-research-fi.json), [synthetic command samples](../../public/data/orbit-research-realism.json), [metric definitions](../../public/orbit/research-metrics.mjs) and [protocol](PROTOCOL.md).

## 5. Debug a feed that looks current but has lost state

~~~
snapshot 1 → level 2 → duplicate 2 → missing 3 → level 4 → snapshot 5
 coherent     coherent                         awaiting     coherent
                                               snapshot
~~~

1. Predict the gap, duplicate, accepted-update and ignored-update counts. Why can't a recent timestamp recover the missing quantity?
2. Add a level update with a backwards clock followed by a fresh snapshot. Check the counters with the importer using invented values and a fixed clock.
3. Pick one new Nasdaq prefix. Identify its covered interval, the selected-symbol comparison scope, and state unavailable to independent comparison. Give an example of a quantity error two agreeing parsers could both miss.
4. Decide what can accompany a public notebook for three sources: a private Nasdaq capture, the licensed normalized FI-2010 data and a synthetic experiment. Identify the source record and transformation for each.

Inspect the [read-only importer](../../public/orbit/research-feed.mjs), [historical acquisition report](HISTORY.md) and [quality tests](test-helpers.mjs).

## 6. Reproduce a finding from its artifacts

1. Rerun an exported synthetic configuration outside the repository output tree, preserving the archived result. Compare rows, seeds, units and method.
2. Repeat the same seed at a different rendering speed. Which fields are meaningful to compare? Distinguish logical scheduler time, CPU wall time and historical UTC.
3. Change one seed, use an unknown matrix axis or corrupt a checkpoint digest in a scratch copy. Predict the difference between rejecting an invalid input and accepting a different experiment.
4. Write a six-sentence notebook entry specifying a question, origin, intervention, measurement, result and limitation. Include one negative or ambiguous finding. A reader should be able to locate the evidence without your browser state.

~~~sh
node orbit/research/test-helpers.mjs
node orbit/research/test-runs.mjs
node orbit/research/test-ui.mjs
node orbit/research/reproduce.mjs public/data/orbit-research-arena.json > /tmp/orbit-arena-replay.json
~~~

The [reproduction entry point](reproduce.mjs) instantiates a matcher per venue. The [numerical test](test-runs.mjs) checks all 177 recorded runs, a restored active checkpoint, an independent single-seed rerun and decision timing. The [interface test](test-ui.mjs) exercises forms and result flows through a Node DOM harness.
