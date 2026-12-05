# Liquidity Under Pressure

How do recurring maker size and transport delay change completion of a synthetic buy order? We ran a 3 × 3 grid of maker quote sizes and base message latencies. Each cell used the same eight seeds, a 40-share institutional TWAP parent, the three-venue Opening Bell scenario and a 420 ms simulated session. Expanded maker size also changes the initial auction submissions in this experiment. All 72 runs used isolated C++/WASM matchers. The [protocol](PROTOCOL.md) lists the frozen seeds.

![Mean parent completion at three size and delay settings](liquidity.svg)

| Maker shares | 1 ms completion | 4 ms completion | 12 ms completion |
|---:|---:|---:|---:|
| 4 | 93.4% | 75.6% | 70.6% |
| 16 | 97.5% | 94.7% | 94.4% |
| 32 | 96.9% | 94.4% | 94.4% |

The 1-to-12 ms increase reduced mean completion by 22.8 percentage points at four shares per quote. At 16 shares the decrease was 3.1 points. Doubling maker size from 16 to 32 at 1 ms slightly reduced completion across these seeds. Agent decisions depend on delivered, lagged views, so a larger displayed order also changes later trading. This grid does not establish a monotonic law or isolate transport delay from the resulting participant responses.

The Market Matrix also supports bounded sweeps over decision delay, extra noise traders, parent size, session horizon, base fee, risk band, reference shock and venue routing. Each full sweep contains nine cells and at most eight seeds. A cell inspector gives per-seed measures and an event reference when the institution received a fill. Session-horizon changes also change the parent deadline. Liquidity denotes recurring maker quantity under this scenario, rather than total available shares.

From the repository root run `node orbit/research/generate.mjs matrix`. Use `python orbit/research/figures.py` with Matplotlib 3.10 to reproduce figures. [Per-run evidence](../../public/data/orbit-research-matrix.json) · [Research runner](../../public/orbit/research-run.mjs) · [Kernel rules](../../public/orbit/kernel-rules.mjs)
