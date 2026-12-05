# When simulated markets fail to resemble real ones

Can a synthetic venue reproduce how often the best bid and ask remain unchanged between observations? The aggregate means nearly coincide. Their evidence differs sharply. Four historical evaluation days supplied 200,269 adjacent transitions. Eight synthetic sessions supplied just 92 eligible adjacent two-sided OFX transitions. Seven of those seeds produced zero usable transitions at the longer sampling interval.

![Quote persistence per historical day and simulated seed](realism.svg)

| Sample | Observed transitions | Mean both unchanged | Range across days or seeds | Mean both move in the same direction |
|---|---:|---:|---:|---:|
| FI-2010 development days 1–4 | 169,424 | 76.04% | 74.39%–77.31% | 2.48% |
| FI-2010 evaluation days 7–10 | 200,269 | 79.40% | 74.55%–82.63% | 2.09% |
| Synthetic OFX, every venue command | 92 | 79.44% | 40.00%–100.00% | 1.73% |
| Synthetic OFX, every tenth command while two-sided | 1 | 0.00% | One eligible seed | 100.00% |

Each FI-2010 observation supplies normalized bid and ask prices in the Auction/ZScore variant. The study compares successive values in one-based rows 1 and 3, the best ask and bid prices. Positive affine scaling preserves the direction and equality of changes within a field up to rounding. We reset transitions at every day boundary. Stock boundaries within each day are unavailable, so a transition could cross between holdings. We did not estimate raw spreads or sizes by reversing normalization.

For Orbit, a fresh C++/WASM matcher replays the OFX command tape after the simulation ends. Capture the best bid and ask after each command. A one-sided book resets the comparison and decimation phase. Both quotes must be present at both ends. At stride ten, sample every tenth command inside each consecutive eligible segment. The single surviving pair came from seed 37. Each day or seed has equal weight in the reported means. A run with no eligible pairs contributes no proportion. [Historical statistics](fi_properties.py) · [Synthetic sampling](../../public/orbit/research-run.mjs) · [Metric definitions](../../public/orbit/research-metrics.mjs)

The 0.04 percentage-point difference in mean persistence coexists with far wider seed variation. A four-pair seed and a 27-pair seed carry equal weight. Many simulated quote sequences become one-sided; repeated sparse periods restrict what the metric can observe. FI-2010 samples span different companies, a different market and a different observation clock. The simulation has no calibrated real-time event rate or trusted link to those companies. These results cannot establish price impact, predictive skill or faithful economics. The earlier days describe a development reference; no model parameter was estimated from it. Evaluation days had already been studied for other questions in v0.2. [Frozen procedure](PROTOCOL.md) · [Previous FI-2010 study](../../quant/v02/REPORT.md)

FI-2010 was created by Adamantios Ntakaris, Martin Magris, Juho Kanniainen, Moncef Gabbouj and Alexandros Iosifidis. Fairdata declares CC BY 4.0 for the normalized research dataset. OrderFlow transformed selected normalized fields into daily adjacent-change counts. [Dataset and license](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [Data paper](https://doi.org/10.1002/for.2543) · [License](https://creativecommons.org/licenses/by/4.0/)

Run `python3 history/fetch_fi.py PRIVATE_DIR --all-test-days`, `python3 orbit/research/fi_properties.py PRIVATE_DIR` and `node orbit/research/generate.mjs realism`. [FI aggregate evidence](../../public/data/orbit-research-fi.json) · [Synthetic evidence](../../public/data/orbit-research-realism.json) · [Figure generator](figures.py)
