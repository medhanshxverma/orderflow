"""Render the publication tables from recorded measurements."""
from pathlib import Path
import json

HERE=Path(__file__).resolve().parent
WEB=HERE.parent/'public/quant'
def load(name): return json.loads((WEB/name).read_text())
def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','|'+'---|'*len(headers)]+['| '+' | '.join(str(x) for x in row)+' |' for row in rows])
def make():
    studies=load('studies.json'); fi=load('fi-study.json'); v=load('verification.json')
    micro=studies['micro'][-1]; fx=studies['daily'][-1]; signals=load('signals.json'); risk=v['pairedRisk']
    a=fi['audit']['test']
    content=f"""# Can the book predict the market?

## A published label needs a clock

Can signed changes in ten levels of quotes distinguish a future uptick or downtick from an unchanged mid? We used the auction-inclusive first anchored fold of FI-2010. The supplied training day has {fi['audit']['train']['sourceRows']:,} rows and the following day has {a['sourceRows']:,}. Each decision sees the signs of changes in 40 quote fields from the preceding snapshot. A positive affine transformation of an individual feature preserves its sign of change, subject to rounding. This avoids fitting a scaler to test data and reduces dependence on the original z-score calibration.

An alignment check found that the dataset's first published label agreed with the contemporaneous sign of the sum of the best bid/ask change directions on {a['publishedLabelAgreesWithContemporaneousQuoteSign']:.1%} of tested snapshots before excluding mixed quote moves. That descriptive association made the label unsuitable as evidence of a tradable next move in this experiment. A diagnostic run using the supplied label happened before this protocol correction. Treat this one-day result as exploratory. Independent untouched days are needed for confirmation.

We froze the learners' settings, shifted the target to the following snapshot and computed its direction independently. When the next best bid and ask both rise, both fall, one moves with the other fixed, or neither moves, the sign of the raw mid change is identifiable without knowing the two input scales. We omitted {a['opposingQuotesOmitted']:,} conflicting test transitions. Performance therefore conditions on this subset after the event. We trimmed ten observations at each file edge plus the last forward endpoint. Raw instrument boundaries and timestamps are unavailable in the distributed matrices, so a few adjoining observations could cross stocks. The label mapping and target differ from the authors' five supplied horizons. We do not claim to reproduce their full nine-fold benchmark.

{table(['Classifier','Accuracy','Macro F1','Multiclass Brier'],[[k,f"{m['accuracy']:.4f}",f"{m['macroF1']:.4f}",f"{m['brier']:.4f}"] for k,m in fi['models'].items()])}

Training used {fi['nTrain']:,} observations. On the {fi['nTest']:,} retained day-two observations the learners all chose the majority class, so none recovered directional recall at the argmax decision threshold. They produced different probability estimates. The confusion matrices, calibration bins, exact hashes and batch inference measurements are in [fi-study.json](../public/quant/fi-study.json). No trading return follows from classification accuracy.

## A controlled comparison

We then asked which models recover a weak, known imbalance effect. The seeded two-level synthetic generator makes each next tick conditional on best-level depth and adds independent randomness. Each sequence covers 12 events. Static estimators use the most recent frame. Four small CPU sequence networks train for five epochs in chronological minibatches. All architecture and hyperparameter choices are fixed in the source. There are two expanding-window validation periods and one final holdout. The split purges both target overlap and overlap with the first test lookback. Normalization fits on training frames only.

{table(['Classifier','Holdout accuracy','Holdout macro F1','Brier'],[[k,f"{m['accuracy']:.4f}",f"{m['macroF1']:.4f}",f"{m['brier']:.4f}"] for k,m in micro['models'].items()])}

The synthetic LSTM and convolutional models receive a different input history from the static classifiers. These results indicate recovery of an encoded mechanism under this seed, with no measured transfer to historical trading. The book CNN + LSTM is a small architecture inspired by spatial-then-temporal processing in DeepLOB. It is independently implemented and was evaluated only on the synthetic series.

## Two daily targets

The frozen Board of Governors H.10 sample contains 2,498 nonmissing noon buying-rate observations of USD per EUR from 2015-01-02 to 2024-12-31. We drop ND rows rather than interpolating. Decisions at observation i forecast either the next observed log return in basis points or the annualized root-mean-square of the next five log returns in percentage points. Irregular holiday gaps span multiple calendar days. All features use fixes at least fourteen calendar days old to allow for weekly release. Last return, five- and twenty-observation mean returns, five-observation RMS and 60-observation exponentially weighted RMS use observed fixes only. Training labels end at least 14 calendar days before the next split. Evaluation windows finish inside their assigned period. Three chronological test periods cover 2020–21, 2022 and 2023–24.

{table(['Next return','MAE (bp)','RMSE (bp)'],[[k,f"{m['MAE']:.3f}",f"{m['RMSE']:.3f}"] for k,m in fx['models']['return'].items()])}

{table(['Next five-fix RMS','MAE (vol points)','RMSE (vol points)'],[[k,f"{m['MAE']:.3f}",f"{m['RMSE']:.3f}"] for k,m in fx['models']['volatility'].items()])}

A linear return model changes RMSE by less than one basis point relative to the random walk. Gradient boosting worsens it in the final period. The linear volatility model lowers MAE relative to the training mean. Overlapping volatility targets are serially dependent. We did not compute iid confidence intervals or significance tests. The study uses revised historical downloads, indicative rates and an assumed publication lag. It cannot establish real-time availability of every vintage.

The interactive **Quant Studio** displays held-out forecasts, confusion matrices, reliability diagrams, calibration bins and twelve-bin error histograms. Each histogram includes every evaluation residual in the selected fold. Exact bin counts and percentile tables are available alongside the charts. [Full results](../public/quant/studies.json) · [training and evaluation code](studies.py) · [FI-2010 evaluation](fi_study.py)

## When alpha disappears

Can a delayed daily momentum rule bear transaction costs? Each full rerun starts with USD 10,000 on the first 2023 observation, waits for twelve eligible observations and targets 2,000 EUR or zero. It acts one observation later at the indicative fix plus a one-basis-point half-spread and one basis point of slippage. Each fill is capped at EUR 600. The cash and position ledger records millionths of USD and reconciles after every fill.

{table(['Commission (bp)','Net return','Before costs, same fills','Fills','Maximum drawdown'],[[x['feeBps'],f"{x['net']:.3%}",f"{x['gross']:.3%}",x['fills'],f"{x['maxDrawdown']:.3%}"] for x in v['scenarios']])}

The zero-commission result was already negative before spread and slippage. Raising commission deepened the loss. These are modeled trades at indicative benchmark observations, and the assumed execution model admits no borrowing or short sales. The **Strategy Lab** reruns execution, shows the equity curve and exposes each fill's decision, inputs, costs and resulting account state.

In the separate synthetic C++ experiment, seed 42 generated {v['exchangeRun']['commands']} commands and {v['exchangeRun']['fills']} engine executions. Of {v['exchangeRun']['sharesRequested']:,} requested shares, {v['exchangeRun']['sharesFilled']:,} filled. The account ended at USD {v['exchangeRun']['end']['equity']:,.2f}. External quotes refresh once per scenario step; pending strategy decisions act on the following quotes. Results have no historical interpretation. [Engine experiment](../public/quant/exchange-run.mjs) · [Accounting](../public/quant/portfolio.mjs)

### A forecast must start after execution

OrderFlow also fit twenty fixed OLS models using the same lagged FX features as the daily research study. For decision observation *i* and execution lag *d*, the target is 10,000 × log(P[i+d+1] / P[i+d]). The predicted return begins at the modeled entry fix. Features end at least fourteen calendar days before the decision. All training labels end by the publication cutoff before 2023. Each selected lag uses its own fitted prediction series. No held-out data determine its coefficients or decision threshold. The initial one-fix model used {signals['models'][0]['trainRows']:,} samples, with its last training target at {signals['models'][0]['lastTrainTarget']}. The record contains {len(signals['decisions'])} decision dates and includes forecast-only tail dates whose outcomes fall beyond the frozen file.

{table(['Execution lag (fixes)','Fills','Gross (same fills)','Net','Max drawdown'],[[x['delay'],x['trades'],f"{x['gross']:.3%}",f"{x['net']:.3%}",f"{x['maxDrawdown']:.3%}"] for x in v['modelStrategy']])}

Positive predictions target EUR 2,000 and all other scores target zero. Averaged over these 2023–24 observations, a positive pre-cost return at one fix became a loss after costs. The delay comparison changes the model target and the executions together. It cannot isolate the causal cost of latency. The holdout period has already been inspected in related studies. This is a subsequent engineering experiment rather than an untouched confirmatory test. [Model fitting](signals.py) · [Dated scores and coefficients](../public/quant/signals.json)

### Static depth and event flow

After each update, the WASM strategy can use either displayed depth imbalance or the signed change in best bid and ask supply, adjusted for a move in either quote price. The event-based signal is normalized by summed displayed depth across the two observations. Its raw form is available in the historical adapter. Both policies delay the decision until the next synthetic quote refresh. The seed-42 OFI run emitted {v['flowStrategy']['fills']} executions from {v['flowStrategy']['commands']} exchange commands and closed at USD {v['flowStrategy']['equity']:,.2f}. The strategy's own fills can alter later displayed depth.

### Currency concentration and joint shocks

For a hypothetical USD 10,000 cash holding, EUR 2,000, GBP 1,200 and two 100-unit European EUR calls, we aligned {risk['n']} common Board H.10 observation dates in 2023–24 before computing {risk['changes']} joint currency changes. The call assumes a fixed six-month tenor, strike 1.05, flat USD rate 3%, EUR yield 2% and volatility 15%. Applying each observed EUR/GBP pair to the marked endpoint portfolio gave USD {risk['value']:,.2f} gross account value, historical 95% one-observation VaR of USD {risk['var95']:.2f} and historical expected shortfall of USD {risk['expectedShortfall']:.2f}. FX asset concentration measured by marked value divided by total equity was {risk['fxConcentration'][0]:.2%} in EUR-linked assets and {risk['fxConcentration'][1]:.2%} in GBP. Missing-date alignment preserves observed joint moves. The user can vary the currency and VaR limits and inspect breaches. This analysis has no independent sector exposure and does not estimate future crisis correlations. [Portfolio calculations](../public/quant/multi-risk.mjs) · [Board GBP source](https://www.federalreserve.gov/releases/h10/hist/dat00_uk.htm)

## The mathematics of uncertainty

How quickly do tree and simulation values approach an analytical reference? The test contract is a European call with spot and strike 100, one year, risk-free rate 5%, zero yield and volatility 20%. The analytical implementation yielded {v['reference']:.6f} USD per unit.

{table(['CRR steps','European call','Difference from analytical'],[[x['steps'],f"{x['price']:.6f}",f"{x['price']-v['reference']:+.6f}"] for x in v['trees']])}

{table(['Antithetic paths','Steps/path','Mean','SE','95% sampling interval'],[[x['paths'],x['steps'],f"{x['price']:.5f}",f"{x['se']:.5f}",f"[{x['low']:.4f}, {x['high']:.4f}]"] for x in v['mcRuns']])}

Sampling uncertainty falls as paths increase in this recorded seeded run. Error need not decrease monotonically for every seed. Standard errors use independent antithetic pair means. The interval estimates sampling error under the model and omits model uncertainty. Asian options use an arithmetic average over post-inception dates. Upper barriers monitor at inception and discrete path steps. Neither includes a continuous barrier correction.

Across eight independent QuantLib {v['quantLibVersion']} reference contracts, maximum absolute European price difference was {v['maxPriceError']:.9f} USD per unit. Each price and Greek was checked with absolute tolerance 0.00003. Finite differences, put–call parity, no-arbitrage bounds, implied-volatility round trips, early exercise, seeded reproducibility and boundary conditions have executable assertions. The CDF approximation limits precision in extreme tails; the numerical solver rejects quotes outside its finite-volatility domain. [Pricing code](../public/quant/pricing.mjs) · [Validation](verify.mjs) · [QuantLib source fixture generator](validate_pricing.py)

A separate same-strike call calendar marks its longer call with its residual maturity when the short call settles. We cross-checked {v['calendarCases']} near-expiry scenario P&Ls against QuantLib across three dividend yields and four terminal spot scenarios. The maximum discrepancy was {v['maxCalendarPnlError']:.6f} USD per 100-unit spread. Net debit is measured without financing. For a positive continuous yield, the static long-far/short-near position can have unbounded downside as short-expiry spot rises because the far call has a discounted spot coefficient below one. At zero yield its lower tail is finite. For a negative yield the asymptotic slope reverses, and the implementation labels a conservative lower bound when required. These statements apply to this two-leg European model at the earlier maturity.

The synthetic surface uses 42 explicit nodes and 30 quadrilateral faces. Withholding the central quote removes four adjacent faces; the inspectable heatmap and maturity slice preserve that missing value. A second experiment masks four wing observations. A test compares every retained value with the complete grid. No missing observation is interpolated. [Surface computation](../public/quant/surface.mjs)

## References and reproduction

* A. Ntakaris, M. Magris, J. Kanniainen, M. Gabbouj and A. Iosifidis, “Benchmark dataset for mid-price forecasting of limit order book data with machine learning methods,” *Journal of Forecasting*, 2018. The FI-2010 data are credited to these authors and BigDataFinance under CC BY 4.0. OrderFlow transformed observations into signed quote changes and next-observation classes and publishes aggregate metrics. [Paper](https://doi.org/10.1002/for.2543) · [Official dataset](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [License](https://creativecommons.org/licenses/by/4.0/)
* Z. Zhang, S. Zohren and S. Roberts, “DeepLOB: Deep Convolutional Neural Networks for Limit Order Books,” *IEEE Transactions on Signal Processing*, 2019. [Author manuscript](https://arxiv.org/abs/1808.03668)
* Board of Governors of the Federal Reserve System, H.10 historical foreign exchange rates, euro area. The source page describes noon buying rates. Published observations are frozen to the displayed period, converted to JSON and attributed. [Source table](https://www.federalreserve.gov/releases/h10/hist/dat00_eu.htm) · [Board copyright notice](https://www.federalreserve.gov/disclaimer.htm)
* J. Cox, S. Ross and M. Rubinstein, “Option pricing: A simplified approach,” *Journal of Financial Economics*, 1979. [Original paper](https://doi.org/10.1016/0304-405X(79)90015-1) · [Options Industry Council model overview](https://www.optionseducation.org/advancedconcepts/black-scholes-formula) · [QuantLib](https://www.quantlib.org/)

Follow [the quantitative laboratory runbook](README.md) to reproduce these tables. These are independent engineering studies implemented and executed with Codex. Model scores, P&L and numerical error apply only to the disclosed configurations.
"""
    (HERE/'RESEARCH.md').write_text(content)
if __name__=="__main__":make()
