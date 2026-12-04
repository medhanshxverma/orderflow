# Quantitative research laboratory

Four browser destinations share the same pricing and accounting modules as the command-line checks. Quant Studio reads recorded predictions. Strategy Lab reruns the selected daily benchmark and a separate C++/WebAssembly exchange strategy. Derivatives Studio reprices hypothetical contracts. Risk Office applies paired EUR/USD and GBP/USD one-observation changes and joint spot/volatility/rate shocks to a user-defined long portfolio.

For v0.2, read [the independently dated FI study, execution sensitivities and empirical intervals](v02/REPORT.md) and [the frozen analysis protocol](v02/PROTOCOL.md). The Quant Studio, Strategy Lab and Risk Office each open an additional on-demand study panel.

Read [the measured studies](RESEARCH.md) for experiment configurations, results, limitations, attribution and primary references.

## Reproduce the numerical results

Use Node 20+ for the ES modules and Python 3.10 with a CPU build of the pinned libraries. The published website has no Python dependency. Run commands from the repository root. Place the optional training environment and raw source data outside the checkout.

```sh
node quant/verify.mjs
python3.10 -m venv ../orderflow-quant-env
../orderflow-quant-env/bin/pip install -r quant/requirements.txt
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
../orderflow-quant-env/bin/python quant/verify_studies.py
../orderflow-quant-env/bin/python quant/studies.py
../orderflow-quant-env/bin/python quant/signals.py
../orderflow-quant-env/bin/python history/fetch_fi.py ../orderflow-private-fi
../orderflow-quant-env/bin/python quant/fi_study.py ../orderflow-private-fi
../orderflow-quant-env/bin/python quant/validate_pricing.py
node quant/verify.mjs --record
python3 quant/reports.py
python3 quant/manifest.py
```

The first command uses the committed WASM build. To test the C++ source against a new build, follow the root README. QuantLib produces an independent expected-value fixture in `quant/quantlib.json`. Optional `python3 quant/fetch_fx.py` refreshes both bounded 2015–24 Board H.10 series using curl and validates record count and order. Keep the frozen version to reproduce the published results. Runtime measurements vary by machine. Float arithmetic and neural-network results can vary with package or hardware changes.

## Public data and model records

| Resource | Origin and use |
|---|---|
| `public/quant/fx.json` | 2,498 H.10 EUR/USD fixes. The Board identifies its information as public domain unless otherwise marked. Conversion preserves dates and numeric values and drops missing observations. The frozen SHA-256 is recorded in studies.json. [Source](https://www.federalreserve.gov/releases/h10/hist/dat00_eu.htm) · [Terms](https://www.federalreserve.gov/disclaimer.htm) |
| `public/quant/gbp.json` | 2,498 Board of Governors H.10 USD-per-GBP fixes with matching dates in this release. Converted to date/value JSON and used for paired risk scenarios. [Source](https://www.federalreserve.gov/releases/h10/hist/dat00_uk.htm) · [Terms](https://www.federalreserve.gov/disclaimer.htm) |
| `public/quant/signals.json` | Pre-2023 OLS fits, coefficients, feature cutoffs and 500 dated holdout predictions for each of 20 post-execution target horizons. Compiled by signals.py from the frozen EUR/USD data. |
| `public/quant/studies.json` | Actual recorded chronological experiments. Includes training/evaluation boundaries, metrics, error quantiles or calibration and sample predictions. Deterministic synthetic microstructure series; historical H.10 return and volatility targets. |
| `public/quant/fi-study.json` | Derived metrics, label alignment diagnostic, class counts, fixed model settings in fi_study.py and source hashes. The FI-2010 matrices remain outside the repository. Credit A. Ntakaris, M. Magris, J. Kanniainen, M. Gabbouj and A. Iosifidis / BigDataFinance, CC BY 4.0. [Record](https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649) · [License](https://creativecommons.org/licenses/by/4.0/) |
| `public/quant/verification.json` | Actual C++ exchange strategy outcomes, cost sensitivity reruns and numerical convergence observations. |
| `quant/quantlib.json` | Independently computed model outputs for eight hypothetical options. |

| Track | Implemented, fit and evaluated |
|---|---|
| Synthetic mid-price class | Training-frequency probabilities with majority argmax, logistic regression, random forest, histogram gradient boosting, LSTM, dilated temporal CNN, level-shared book CNN + LSTM and small transformer. Three expanding folds; seed 1579. |
| Historical FI-2010 first fold | Training prior, logistic regression, random forest and gradient boosting on signed changes in forty quote fields. One exploratory forward evaluation. |
| Historical FX returns | Zero-return random walk, training mean, linear regression, fixed ARIMA(1,0,0) conditional least squares, gradient boosting. |
| Historical FX volatility | Training mean, trailing RMS, EWMA variance, linear regression and gradient boosting. EWMA is the selected conditional-volatility alternative to GARCH. |

All research tasks are supervised at fixed horizons. The public bundle stores original OLS coefficients and recorded predictions for the execution-lag study. Neural-network weights and third-party learned parameters are excluded. The source can regenerate all fits. No return or forecast is a trading instruction.

See [the exact public asset ledger](PUBLIC_DATA.md) for hashes, sizes, data windows, publication bases and uses.

## Backtest execution and accounting

Daily strategies cover buy-and-hold, momentum, mean reversion, moving-average crossover and a fitted OLS signal. In the model run a decision at i targets log return from the modeled entry at i+d to the following fix at i+d+1. Each delay has separately fitted coefficients and dated predictions. Features and training labels must have cleared the fourteen-day publication lag. The autopsy displays the actual score, latest observed feature fix, decision and eventual fill. Cost, fill caps and account accounting use the same path for every strategy. The long-only account posts USD cash in integer millionths, marks FX units at the observed reference rate, uses weighted-average cost and charges commission separately. The equality checked at every step is

`equity − initial = realized P&L + unrealized P&L − cumulative commission`.

A positive position target admits a new request after the configured delay. Each request is immediate-or-cancel and can partially fill. The underlying indicative fix is observable historical data. Spread, slippage, volume cap and fill prices are assumptions. The research account earns zero interest, holds no working orders, borrows no funds and never shorts. H.10 currency fixes have no corporate actions. Average exposure is the mean invested fraction. Turnover is the sum of absolute traded notionals divided by initial capital. Annualized daily measures use 252 observations, a zero risk-free rate and sample standard deviation. Sortino uses downside RMS relative to zero. Ratios with zero denominators have no reported value. The benchmark is a fully invested, cost-free EUR position.

For event-level studies, use a locally held pair and a private output path. Two thousand observations from the GOOG ten-level LOBSTER sample were exercised locally. Neither restricted records nor their research return appear in the public bundle.

```sh
python3 quant/lobster_quotes.py ../private-data/goog.zip ../private-data/quotes.json --limit 2000
node quant/event_strategy.mjs ../private-data/quotes.json 'Book imbalance'
node quant/event_strategy.mjs ../private-data/quotes.json 'Order flow imbalance'
```

The event mode consumes the next displayed opposite quote up to that side's supplied size and a cap of five units. Each subsequent recorded snapshot resets available size. This assumes replenishment and ignores the historical response to the hypothetical order. Price/time queue priority and passive fills cannot be inferred. The generic API also accepts user-generated model scores with documented order-time alignment. Supply `score` on each event bar only when timestamp provenance is known.

The independent WASM exchange mode generates a 120-step synthetic market. It posts a bid and ask, executes the previous signal via an actual engine market order, books actual structured trade events and reads remaining displayed imbalance. At the next step its external liquidity provider cancels residuals and posts fresh quotes. The entire run uses a separate engine instance. The strategy can read static book imbalance or price-aware order flow imbalance. For OFI, supply changes are divided by the summed displayed quantity over two observations. Fees, position cap, threshold and seed are configurable. The public desk and research study maintain separate accounts.

## Pricing and risk conventions

Options assume geometric Brownian motion, flat annual continuously compounded rates and yield, and constant volatility. Spot/strike are USD per unit. Time is calendar days divided by 365. Theta is price per year of calendar time, vega per 1.00 absolute volatility change and rho per 1.00 rate change. Displayed ambiguous boundary Greeks are blank. Price domains are checked, including expiry, volatility zero, invalid no-arbitrage inputs and a finite IV solver bracket of 0–500%. The CRR tree refuses invalid risk-neutral probabilities. Arithmetic Asian payoffs average post-inception fixes. The discretely monitored upper knockout includes inception. Pair-wise antithetic estimates drive Monte Carlo uncertainty. The 3D surface uses explicit model nodes, with a heatmap, exact table, rotation, zoom, tenor slices and flat-vol comparison. Missing central or wing nodes can be intentionally masked. Every adjacent face is removed and the maturity slice leaves a gap. Click a displayed point or table cell, or use the labeled selectors, to inspect the exact grid value. The curves do not interpolate masked quotes. The model has no live feed or arbitrage-free calibration.

Historical VaR uses the ceil(5% × n)-th worst one-observation return. Expected shortfall averages those worst observations. Parametric VaR uses mean and sample standard deviation under a normal assumption. The spot scenarios revalue both underlying and options; historical repricing holds time, vol and rates constant. Risk Office also reprices joint spot, vol and rate shocks. Risk Office takes an inner join of contemporaneous H.10 EUR and GBP fixes, applies each historical pair of changes to current holdings, reprices the EUR call, and checks maximum currency allocation and historical VaR against editable research limits. The scenario portfolio has no sector mapping, hedging, funding cost or exercise account. Losses can exceed estimated VaR.

## Coverage and limitations

* FI-2010 authors' original nine-fold results, clean per-instrument boundaries and publisher normalization calibration history were not reproduced. No model-selection significance or economic edge was established.
* The public daily series is a benchmark with a release-lag approximation and no vintage reconstruction.
* Neural training covers a synthetic controlled setting. The simplified book CNN + LSTM and transformer are small independent studies. No supplied weights are imported.
* Surface scenarios are synthetic. Same-expiry multi-leg payoffs include analytic tail bounds. A same-strike call calendar reprices its longer leg at the shorter expiry, displays the remaining time value and separates tail bounds from the chart range. Twelve scenario P&Ls are cross-checked against QuantLib. Continuous barrier corrections and calibrated arbitrage-free surfaces are outside the verified implementation.
* Browser risk uses EUR and GBP currency exposures and one EUR option. No live trading or real-money account is involved.

## Study exercises

1. **Matching to the ledger.** Read `public/quant/exchange-run.mjs`. At a step with insufficient ask size, trace requested quantity to the sequence-numbered fill. Explain why equity changes before the following mid move.
2. **Implement a pricing function.** Derive discounted expected payoff under a lognormal terminal spot. Write a standard-library European call pricer, then test it against all calls in quantlib.json. Explain the sign of put delta and the units of vega.
3. **Build a forecasting baseline.** Using fx.json, write an evaluator predicting zero next-observation log return in basis points. Calculate the first final-holdout target manually. Extend the evaluator with a historical mean fitted strictly before the test period.
4. **Find a timing error.** Change a temporary local copy of the decision calculation to submit at the same historical fix that produced its signal. Identify which assertion or invariant would expose the error. Explain why a published label can still be unsuitable for the intended availability time.
5. **Cost sensitivity.** Derive realized and unrealized P&L for two buys at different prices followed by a partial sale. Compare your arithmetic to the submitted transaction records. Explain why gross returns on the same fills do not equal an independently rerun zero-cost portfolio in all cases.

[Worked answers](SOLUTIONS.md)
