# Directional recall, queue position and forecast uncertainty

The v0.1 first-fold FI-2010 study remains reproducible: its four classifiers predicted stationary on 44,848 eligible observations, with 74.80% accuracy, 0.2853 macro F1 and zero directional recall. V0.2 asks a different question on different dates. Can a classifier recover directional recall on four previously uninspected days, and what does it give up to do so? [Preserved first-fold evidence](../../public/quant/fi-study.json) · [V2 protocol](PROTOCOL.md)

![Four-day macro F1 for a balanced forest, persistence and majority; directional precision and recall for the forest](decisions.svg)

## Four future equity-book days

The original FI-2010 paper uses ten Helsinki trading days and five stocks. Its nine anchored folds train on all earlier days and test on the next. Each observation aggregates ten events. The authors describe horizons 1, 2, 3, 5 and 10, thresholds on future average midpoint movement and mean and standard deviation of fold metrics. The catalogue provides auction-inclusive or ex-auction matrices with different scaling, 144 features and five supplied labels. Positive and negative directions have publisher codes 1 and 3; our class order is down, flat, up. [Authors’ protocol, equations and feature definitions](https://arxiv.org/pdf/1705.03233) · [Official publisher record](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649)

We extracted the train member of auction-inclusive z-score CF1 and the nine individual test members. They constitute ten separate day matrices. Positive affine scalings can differ across members. We never concatenate their raw normalized values into a continuous ticker tape. Each daily feature window resets. The calendar labels below map the stated June 1–14, 2010 study span to its ten trading weekdays; civil times are unavailable in the matrices. [Input hashes and CRCs](fi-members.json)

| Role | Inferred dates in June 2010 | Eligible observations | Uses |
|---|---|---:|---|
| Fit | 1–4 | 168,573 | Fixed model hyperparameters, learned coefficients and class weights |
| Calibrate | 7 | 40,943 | Unweighted multinomial calibration of each learner’s log probabilities |
| Select decision threshold | 8 | 47,007 | Choose the smallest directional multiplier attaining highest macro F1 on a fixed eight-value grid |
| Evaluate | 9, 10, 11, 14 | 199,501 | Report results from frozen models, calibration and threshold policies |

The v0.2 protocol was written before inspecting these four evaluation days. Its SHA-256 is in the results. Days 1 and 2 were already inspected in v0.1. This study treats those as development dates. No evaluator chose a new fit, threshold or loss from the final days. The four-day scheme intentionally holds the fits fixed rather than reimplementing the original expanding nine-fold paper result.

### Which transition is being labeled?

For decision index i, all model inputs end at i. The first 40 features are the within-field directions of change of the ten levels’ prices and quantities at i. The next 40 are trailing means over eight such changes, requiring observations i−8 through i. Signed changes avoid reconstructing pricing levels, raw size or the publisher’s normalization parameters. Relative supply signs are usable features, but physical depth ratios and event-based OFI require comparable positive raw quantities.

The primary target uses bid and ask movements from i to i+1. When they move in compatible directions, changes in the true midpoint have the same sign. We trim 21 edge rows per day and omit opposing moves from primary scoring. Among holdout days, 688 such transitions were omitted. This target conditions on a property observed after the decision; a live strategy could not know this subset in advance.

We independently inspected the paper's 20 spread-and-midpoint rows on the previously inspected CF1 training day. One-based row 51 uniquely matched all compatible next-midpoint directions there, including all compatible nonflat transitions. Its sign matched all eligible primary labels on every other file. We used this field **only for a secondary sensitivity**, without changing the learners or their selected rules. Including the opposing moves yielded 200,189 transitions and balanced-forest macro F1 of 0.4261, compared with 0.4264 for the primary target. No learner receives row 51 at decision or at training as a feature. [Pipeline](fi_experiment.py) · [Recorded audit](../../public/quant/fi-v02.json)

The catalogue's row 145 agrees more often with the contemporaneous unthresholded quote direction than with our next-snapshot direction. On the four test days respectively, contemporaneous agreement was 89.10%, 92.71%, 91.94% and 91.35%; forward agreement was 60.34%, 72.54%, 70.03% and 67.73%. The original paper’s target and threshold differ. This audit cannot establish that the authors’ labels are erroneous.

The source gives five names and day roles, but no trusted stock IDs, offsets or within-day timestamps for individual matrix rows. We cannot verify instrument-specific performance. **Conditional bound:** if each day contains exactly five contiguous instrument blocks, at most 4 × 9 = 36 decision windows per day can straddle a stock boundary (eight lookback changes and one lookahead). If the rows are interleaved this bound does not apply. The study makes no symbol-specific identity or execution claim.

### What did weighting buy?

The models use unweighted logistic regression, inverse-class-frequency-weighted logistic regression and a class-weighted random forest (48 trees, depth 9, minimum leaf 32, seed 1579). A single calibration day maps log probabilities to an unweighted multinomial distribution. The subsequent selection day chose a ×4 direction multiplier for each learned model. Neither step uses an evaluation-day label. Decision loss charges 2 for reversing direction, 1 for direction calls on a flat period and 1.5 for a flat call on a move. This abstract loss is independent of currency P&L.

| Decision on the pooled test days | Macro F1 | Accuracy | Down precision / recall | Up precision / recall |
|---|---:|---:|---:|---:|
| Training-majority baseline | 0.2963 | 80.00% | 0 / 0 | 0 / 0 |
| Previous quote-direction baseline | 0.3533 | 69.05% | See confusion matrix | See confusion matrix |
| Unweighted logistic, selected threshold | 0.4160 | 69.37% | 20.73% / 23.74% | 21.37% / 20.54% |
| Balanced logistic, selected threshold | 0.4139 | 69.05% | 20.47% / 23.59% | 20.96% / 20.62% |
| Balanced forest, selected threshold | 0.4264 | 65.20% | 20.05% / 33.85% | 21.12% / 27.81% |

The forest's threshold macro F1 was 0.4137, 0.4273, 0.4387 and 0.4145 across the four days. Its raw balanced argmax achieved 0.3818 pooled macro F1. Unweighted logistic with a selected cutoff slightly exceeded class-weighted logistic with the same selection procedure, so weighting alone cannot explain the gain. The forest’s Brier score fell from 0.6101 to 0.3284 after calibration. Unweighted logistic Brier worsened from 0.3370 to 0.3403. Calibration targets probability quality; a calibrated argmax need not maximize macro F1. The forest’s fixed expected-cost rule returned 0.2963 macro F1 with about 0.300 loss per observation. Its selected threshold scored 0.4264 macro F1 with higher abstract loss of 0.432. The extra predicted directions were usually wrong. Four days and unknown stock boundaries do not support a general profitability estimate.

All confusion matrices, raw versus calibrated probability scores, confidence bins, precision, recall, loss and per-day outcomes are recorded. The interactive Quant Studio V2 study switches the learner, decision rule and held-out date. [Aggregate evidence](../../public/quant/fi-v02.json) · [Original v0.1 research](../RESEARCH.md)

## Execution delay, liquidity and queues

**Indicative EUR/USD.** We reran 36 dated configurations using the frozen pre-2023 execution-aware score archive. The forecast at i predicts the return beginning at the modeled fill i+d and ending at i+d+1. We varied delay (1 or 5 fixes), capacity (100, 600 or 2,000 EUR), commission (0, 2 or 10 bp), and reset accounts independently at the start of 2023 and 2024. Each run begins with USD 10,000, with one basis point each of modeled half-spread and slippage, long-only target EUR 2,000 and exact cash/holding reconciliation. Independent annual resets change the starting exposure and available signal sequence, so these two annual returns should not be chained to reconstruct the original continuous run.

At a one-fix delay, EUR 600 cap and 2 bp commission the 2023 account filled 45.97% of requested units, executed 94 fills and returned +0.1814%. The same specification in 2024 filled 45.95%, executed 48 fills and returned −0.1577%. Across all annual scenarios, returns ranged from −3.0336% to +0.4371%. This range is a sensitivity grid rather than a confidence interval or a tuned parameter recommendation. H.10 provides indicative fixes, not executable prices or available size. [All configurations](../../public/quant/execution-v02.json) · [Execution and assertions](execution.mjs)

**Passive equity-style simulation.** Each of 64 seeds generates eight future bid additions and market sells before matching. A 24-share test bid at 99.99 joins the same FIFO queue behind a specified initial quantity after 0, 2 or 5 steps. One offer starts at 100.01. All scenarios for a seed reuse the same exogenous tape. Every fill must reference the strategy order as maker in an actual C++/WASM trade event. The final state reconciles filled units plus residuals to 24, marks at the hypothetical 100.00 mid and reserves no capital for another pending order. At the last step any remaining bid is cancelled.

| Initial shares ahead | Arrival step 0 fill rate | Step 2 | Step 5 |
|---:|---:|---:|---:|
| 0 | 100.00% | 98.76% | 61.65% |
| 12 | 96.42% | 84.90% | 54.56% |
| 36 | 23.44% | 7.94% | 1.24% |

With 36 initially ahead and a five-step delay, 60 of 64 orders received no shares; four partially filled. These are real engine executions in **synthetic equity-style conditions**. We did not assign a historical trader a fabricated queue rank. The public Strategy Lab accepts selectors for these recorded scenarios. The 2 bp commission affects hypothetical cash and P&L, never FIFO eligibility. [Reproduction and accounting checks](verify_execution.mjs)

**Privately held GOOG event study.** On 5,000 paired top-of-book snapshots from 2012-06-21, we ran 24 combinations of a depth-imbalance or price-aware order-flow-imbalance signal, caps of 1 or 5 shares, delays of 1 or 5 observations and 0/2/10 bp fees. One basis point of slippage was assumed. An order can aggressively consume observed opposite size; a later snapshot resets that size. We verified long-only inventory, cash, per-fill caps and final ledger reconciliation. Exact quote rows, trading outcomes and monetary results stay private. Raw bid/ask sizes make physical imbalance meaningful here. [Local-only entry point](private-equity.mjs) · [LOBSTER schema](https://php.lobsterdata.com/info/DataStructure.php)

## How stable are forecast intervals?

We fit a new OLS FX model on information available before 2021, kept the 14-calendar-day publication allowance, then reserved 2021–22 for empirical absolute-error calibration. The last training label was December 21, 2020; the last calibration label was December 20, 2022. For nominal 90% coverage, each forecast uses the ceil(0.9 × (n+1))-th sorted calibration error as its half width. FX labels cross neither the calibration cutoff nor an annual test boundary.

| Execution lag | Calibration count | Half width | 2023 covered | 2024 covered |
|---:|---:|---:|---:|---:|
| 1 fix | 490 | 84.37 bp | 231/247 (93.52%) | 242/249 (97.19%) |
| 5 fixes | 486 | 85.89 bp | 232/243 (95.47%) | 238/245 (97.14%) |

These are empirical coverage rates under historical dependence and regime shifts; exchangeability is unverified. Wide bands can score high coverage without providing precise point forecasts. This later experiment revisits previously studied FX years and is exploratory. [Interval evidence](../../public/quant/fx-intervals-v02.json) · [Calibration source](uncertainty.py)

**Independent equity context.** Using the authors' 2021 revised vintage of the old NYSE monthly price index, we compared zero change, an 1870–89 fitted mean, and lagged monthly persistence. Each target is next month's index price return. Features stop before the decision month. An index change measures price appreciation, excludes dividends, and supplies neither an executable quote nor participation capacity. The study uses months with positive quoted-security counts and omits 1914 from evaluation. Historical revisions, compiler smoothing of source gaps and changing constituents limit interpretation. Only aggregate metrics are released.

The zero-change model's ±5.2367 percentage-point band from 119 calibration observations (1890–99) covered 155/167 targets in 1900–13 (92.81%) and 117/131 in 1915–25 (89.31%). Its RMSE rose from 3.020 to 4.047 percentage points between periods. Lagged persistence had larger errors in both periods. The empirical intervals and synthetic queue experiments answer different questions; no fills or investment returns were attributed to the historical index. Data made available through the International Center for Finance at Yale University. [Yale source](https://som.yale.edu/centers/international-center-for-finance/data/historical-financial-research-data/new-york-exchange) · [Goetzmann’s vintage and gap notes](https://williamgoetzmann.com/new-york-stock-exchange/) · [Aggregate evidence](../../public/quant/equity-v02.json) · [Acquisition and evaluation](equity_index.py)

## Reproduce and inspect

Use the Python environment pinned in [the quant runbook](../README.md). Commands below run from the repository root. The external data directory must be outside the checkout. The index acquisition refuses source hash changes until reviewed. Both original study artifacts and the v0.1 journal remain available.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
python history/fetch_fi.py ../orderflow-private-fi --all-test-days
python quant/v02/fi_experiment.py ../orderflow-private-fi
python quant/v02/uncertainty.py
python quant/v02/equity_index.py ../private-data/old-nyse-index.csv
node quant/v02/execution.mjs
python quant/v02/verify_public.py
python quant/v02/verify_pipeline.py
node quant/v02/verify_execution.mjs
python quant/lobster_quotes.py ../private-data/goog.zip ../private-data/quotes.json --limit 5000
node quant/v02/private-equity.mjs ../private-data/quotes.json ../private-data/equity-results.json
python quant/manifest.py
```

Optional plotting uses matplotlib 3.10.5 and `python quant/v02/figure.py`. Classifiers and intervals ran in the CPU research environment. Reproduction checks compare counts, dates, hashes, decision rules and reconciled outcomes. Per-file numerical rounding and a different machine-learning implementation may vary predictions. [Executed verification](verification.txt) · [Case study and independent coding work](LEARNING.md)

**FI attribution.** Adamantios Ntakaris, Martin Magris, Juho Kanniainen, Moncef Gabbouj and Alexandros Iosifidis / BigDataFinance, CC BY 4.0. OrderFlow transformed anonymized quote changes into immediate and temporal features, generated next-transition labels and published aggregate research outputs. No FI matrix, stock-level sequence, Goetzmann index history or private LOBSTER result is distributed here. No deep model or broker is required to reproduce the V2 studies. Medhansh Verma directed the project. Codex implemented and executed these studies; these artifacts do not attest to independent completion of the learning exercises. [FI metadata and license](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
