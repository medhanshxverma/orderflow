# A Fragmented Market

Which routing rule minimized average shortfall on eight paired artificial days? The best observed nominal-price rule averaged USD 1.2533 per 40-share buy mandate. The fee-adjusted rule filled slightly more shares on average and cost USD 1.3058. Quoted fees alone could not determine subsequent fills on a delayed, moving book. [All forty runs](journal-evidence.json)

![Eight-seed ranges of shortfall and traded volume by venue for five simulated routing rules](figures/fragmented-market.svg)

Three venues trade the same hypothetical stock. Each has an independent C++ matcher, a different fee and a different simulated message delay. The five routers use only observations already delivered to the buyer. Seeds, default liquidity and TWAP parent scheduling are held fixed within each paired comparison. One intervention can change market outcomes and later decisions. The exogenous reference process continues to use its separate common stream.

| Router | Mean filled / 40 | Mean shortfall, USD | Observed range, USD | Filled OFX / LUX / ARC across seeds |
|---|---:|---:|---:|---:|
| Best price | 38.125 | 1.2533 | 0.5915–2.3835 | 123 / 85 / 97 |
| Price plus fee | 39.000 | 1.3058 | 0.9072–2.3835 | 134 / 89 / 89 |
| Displayed depth | 39.000 | 1.4509 | 1.0725–2.3185 | 108 / 105 / 99 |
| Lowest latency | 38.625 | 1.2639 | 0.8718–2.4235 | 132 / 134 / 43 |
| Split across venues | 39.000 | 1.2996 | 0.7722–2.3835 | 132 / 84 / 96 |

Shortfall includes commissions and the marked opportunity cost of unfilled shares at the deadline. The lowest-latency router primarily used OFX and LUX, and still executed 43 shares at ARC when observations there were eligible. Across eight seeds the shortfall ranges overlap. These descriptive ranges and small average differences establish no universal ranking and carry no live execution claim.

## Reproduce and learn

Run `node orbit/journal-evidence.mjs` for seeds 19, 37, 71, 97, 137, 173, 229 and 311. Recover one router's mean from the per-seed rows. Then recompute the comparison after omitting opportunity cost and explain which incomplete parents would receive a different evaluation. [Routing score and schedule](../public/orbit/kernel-rules.mjs) · [Controlled-experiment assignment](KERNEL_EXERCISES.md) · [Worked checks](KERNEL_SOLUTIONS.md)
