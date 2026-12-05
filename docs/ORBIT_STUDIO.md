# Rendering, worker and reproducibility laboratory

The original curriculum and worked answers remain available. Work through the kernel, protocol and quantitative labs before changing the renderer. Each exercise starts with a small experiment and has an independent implementation task. [Kernel assignments](../orbit/KERNEL_EXERCISES.md) · [Protocol assignments](../protocols/CURRICULUM.md) · [Quantitative assignments](../orbit/research/CURRICULUM.md)

## One worker, two clocks

```
input → message ID → worker queue → simulated time/sequence → reply → browser frame
```

Read the worker controller and browser session in order. Change the playback rate, capture a checkpoint at the same scheduler step in both runs and compare digests. Then pause while an outstanding reply is pending. Debug any visible jump after pausing by separating the reply from the next scheduled tick. Implement a one-in-flight controller that can resume, seek and cancel. Explain which transitions may alter the ledger. [Browser controller](../public/orbit/session.mjs) · [Worker](../public/orbit/worker.mjs)

## Render one event in three representations

```
recorded fill → time / endpoints / quantity → SVG selection
                                         → Canvas hit map
                                         → WebGL vertices
```

Trace a trade ID through Causal Lens and its keyboard-accessible table. In a scratch module, plot these same endpoints with Canvas 2D and a list of hit circles. Then describe or implement the equivalent vertex buffer and instance IDs in WebGL. Change the device-pixel ratio. Debug alignment between CSS coordinates and the backing buffer. Provide a select element for keyboard-only inspection. Ask when the additional renderer pays for its memory and picking complexity. The shipping default uses SVG at its bounded actor count. [Semantic scene](../public/orbit/scene.mjs) · [Accessible financial views](../public/orbit/analysis.mjs)

## Reproduce a state with an experiment in flight

```
initial seed + external inputs → replay to target → full state → logical hash
```

Capture before an incoming manual IOC, run it to completion, then rewind and replay across the decision. Add one delayed input at the same simulated time as a scheduled task. Compare prices, fees, identity watermarks and pending messages at both checkpoints. Write a comparator that reports the first differing ledger field when you edit a copy. Explain how a digest can detect accidental changes while still needing a trusted producer for authenticity. [Rewind test](../orbit/verify-rewind.mjs) · [Restore implementation](../public/orbit/kernel.mjs)

## Interpret an Analyst result

```
validated typed request → approved adapter → computed number or citation
fixed local corpus → shortlist → constrained model ID → exact published excerpt
```

Compare a broker-action rejection, the option-price tool and a missed model citation. Re-score the optional model using a question the shortlist has never seen. Count a wrong citation as wrong even if the excerpt is copied exactly. Independently implement a two-case evaluation containing a grounded answer and an unrelated question. Explain why test counts for deterministic tools and probabilistic citation selection need different denominators. [Typed adapters](../public/orbit/analyst.mjs) · [Local model evaluation](../orbit/model-evaluation.json)

## Worked answers

The other sources include separate answer keys. [Kernel solutions](../orbit/KERNEL_SOLUTIONS.md) · [Protocol solutions](../protocols/SOLUTIONS.md) · [Research solutions](../orbit/research/SOLUTIONS.md) · [Interface solutions](ORBIT_STUDIO_SOLUTIONS.md)
