# A Market in Parallel

What changes if future maker orders shrink after a market has already submitted its initial auction orders? For each of eight seeds the kernel created one checkpoint. Two independent kernels restored the checkpoint. One kept recurring maker size at 16. The second changed it to four. The pending initial submissions stayed at their original sizes in both arms. This differs from the [liquidity grid](LIQUIDITY.md), where the intervention applies at construction. [Runner and checkpoint verification](../../public/orbit/research-run.mjs)

![Paired filled shares before and after reducing future quote size](parallel.svg)

| Outcome | Control mean | Intervention mean | Mean paired change | Minimum to maximum paired change |
|---|---:|---:|---:|---:|
| Parent shares filled | 38.125 | 31.500 | −6.625 | −16 to −1 |
| Two-sided OFX publication spread, ticks | 4.868 | 5.852 | +0.984 | −1.814 to +2.266 |
| Buy shortfall, bp | 3.133 | 3.635 | +0.502 | −0.791 to +2.148 |
| All-venue executed shares | 330.25 | 213.00 | −117.25 | −160 to −74 |

All eight parents filled less in the intervention. Spread and shortfall effects changed sign across seeds. The average spread includes only two-sided OFX publications, weighted equally per publication. Endogenous decision paths can diverge after the change. The reported range describes these eight pairs, without estimating a population confidence interval.

The interface can also fork at scheduler step 24, step 72 or the visitor's current active workspace checkpoint. Later checkpoints may contain in-flight messages at their earlier scheduling times. The comparator records each origin digest, branch ancestry, config, simulated time and first event after fork. It verifies the original serialized state remains identical after both arms finish. A single imported scenario is one comparison and cannot supply a multi-seed distribution.

Run `node orbit/research/generate.mjs parallel` and `node orbit/research/test-runs.mjs`. [Paired evidence](../../public/data/orbit-research-parallel.json) · [Kernel replay implementation](../../public/orbit/kernel.mjs) · [Figure generator](figures.py)
