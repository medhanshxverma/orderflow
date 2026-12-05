# One Order, Five Execution Policies

Does faster completion reduce implementation shortfall in an artificial market? Five policies bought the same 40-share parent at normal and thin maker provision. The 80 runs used eight matched seeds in each condition. Agents observed delayed market-data and execution reports. Each child went through the exchange risk check, venue matcher and portfolio accounting. The synthetic session ended at 420 simulated ms. Its parent execution window began at 52 ms and ended at 380 ms. [Execution policies](../../public/orbit/kernel-rules.mjs) · [Study protocol](PROTOCOL.md)

![Mean and range of buy shortfall by execution policy](execution.svg)

| Policy | Normal mean shares | Normal mean shortfall | Thin mean shares | Thin mean shortfall |
|---|---:|---:|---:|---:|
| Immediate | 40.000 | 2.95 bp | 38.625 | 5.05 bp |
| TWAP | 38.125 | 3.13 bp | 37.000 | 4.83 bp |
| VWAP | 37.125 | 3.07 bp | 35.875 | 4.61 bp |
| POV | 38.750 | 3.46 bp | 27.375 | 3.88 bp |
| Adaptive | 40.000 | 3.36 bp | 38.000 | 4.87 bp |

Immediate targets the full outstanding parent. TWAP targets cumulative linear time. VWAP follows a fixed cumulative volume profile supplied before the run. POV targets 22% of the increase in delivered market volume. Adaptive adds 16 percentage points of progress when the observed spread meets the algorithm's narrow-spread test. Outstanding and filled shares reduce the next desired child. A venue can expire a child with residual quantity.

For a buy order, gross filled cost is executed notional less arrival mark times filled shares. Add paid fees and residual shares times the difference between deadline and arrival marks. Divide by parent shares times arrival mark to obtain basis points. The kernel uses a consolidated midpoint when two-sided prices exist and its documented last-mark fallback otherwise. The exposure measure integrates unfilled shares over the execution interval, in share-ms. Divide by the interval length to get average exposed shares. Per-fill slippage excludes fees and uses the arrival mark as denominator. The simulated VWAP benchmark uses realized market trading in the parent window and is available only after observation. Fees are charged per share after rounding up to the fixed-point currency quantum. The evaluator independently reconciles the notional, fees, venue allocations and recorded child fills. [Metric implementation](../../public/orbit/research-metrics.mjs) · [Checks](test-runs.mjs)

POV had the lowest mean thin-condition shortfall while filling 27.375 of 40 shares on average. Marking an unexecuted share to a terminal opportunity cost differs from charging the cost of an immediate full-size liquidation. Reversing the effect of residuals could change a policy ranking. Eight seeds, a hypothetical instrument, simple participant rules and two modeled conditions do not support a trading recommendation.

Run `node orbit/research/generate.mjs arena` and `node orbit/research/generate.mjs arenaThin`. Each result includes the first seed's child-event trace for all five policies. [Normal provision](../../public/data/orbit-research-arena.json) · [Thin provision](../../public/data/orbit-research-arenaThin.json) · [Figure generator](figures.py)
