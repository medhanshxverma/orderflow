# Interpreting a forecast that calls more moves

Start with the released confusion matrix. On four Helsinki trading days, the balanced forest called 32,892 downward moves. Only 6,595 occurred. Calling more moves increased macro F1 over persistence while raising the abstract decision loss above the majority rule. A quantitative researcher needs to be able to explain both outcomes before proposing an order. [Results and data lineage](REPORT.md) · [Machine-readable observations](../../public/quant/fi-v02.json)

## Independent assignments

1. **Rebuild the scorecard.** Write a standard-library function that accepts an arbitrary 3 × 3 confusion matrix in actual-by-predicted orientation and returns per-class precision, recall, macro F1, accuracy and average decision loss. Specify how it handles an empty row or column. Check it against both the forest and the majority rule. Then change the loss of reversing direction from 2 to 4 and identify precisely which matrix cells change the average.
2. **Find the leakage.** Create 100 synthetic 40-column observations. Compute signed changes and trailing eight-change means at each decision. Replace every observation after decision 60 with a large different value. Write a failing test for a centered window and a passing one for a trailing window. Identify the first forward target allowed to change. Explain why similarly trimmed day boundaries cannot guarantee instrument boundaries on FI-2010.
3. **Calibrate a decision.** For class probabilities (0.22, 0.62, 0.16), manually compute raw argmax, ×4 directional score and the expected loss of each action under the recorded matrix. In a short note, explain which method you would select to optimize the stated loss and which development dates you would need before altering the loss or score grid. Compare the June 7 calibrated and uncalibrated Brier scores on the released evidence.
4. **Replay a queue.** Submit an initial ten-share bid, then a four-share passive bid at the same price. A market sell for 12 arrives. Journal the trades, remaining own order, held shares, cash and fees at 2 bp on a 99.99 fill. Vary only which bid arrived first. Extend to multiple fills and verify filled shares plus live residual equals quantity requested until cancel. Compare the notebook-scale example with the 64-run scenarios. [Queue experiment](execution.mjs)
5. **Evaluate an interval.** Implement the finite-sample absolute-residual quantile without using a library quantile interpolator. Calculate the order statistic when there are 490 calibration residuals and nominal coverage is 90%. Recalculate both year-specific FX coverage figures from counts. Demonstrate a systematic change to all 2023 prices leaves the pre-2023 half width untouched. Describe why an exchange holiday or a revised historical series can affect the interpretation.
6. **Differentiate a price.** For a European call with spot and strike 100, annual volatility 20%, one year to expiry, continuously compounded rate 5% and zero dividend, compute delta with central differences at spot bumps 1, 0.1, 0.01 and 0.001. Compare with analytic delta and explain the impact of roundoff at much smaller bumps. Then price a short 30-day call and long 90-day call at the short expiry, keeping 60 days of time value in the long leg. Verify calendar value directly equals long-leg mark minus near-leg intrinsic at spots 80, 100 and 120. [Derivatives implementation](../../public/quant/pricing.mjs) · [Independent reference fixture](../quantlib.json)

Save your own implementation, test output and a short decision memo separately. These assignments have no recorded individual submissions.

## Worked checks

- The forest has 19,482 actual down moves. Down precision is 6,595/32,892 = 20.05% and recall is 6,595/19,482 = 33.85%. The sum of all diagonal cells is 130,080 of 199,501. Raising reversal cost by 2 adds 2 × (2,552 + 3,160) / 199,501 to the average loss. This changes a policy evaluation; optimizing a new policy would require a fresh development and evaluation design.
- A trailing mean ending at decision 60 uses changes ending at 53 through 60, and consequently reads observations 52 through 60. Replacing data starting at 61 can change target 60. Unknown instrument boundaries can contaminate windows even if their time indexing within a file is causal.
- Raw argmax is flat. Multiplication gives (0.88, 0.62, 0.64) so the selected threshold calls down. The expected losses for down, flat and up are respectively 0.94, 0.57 and 1.06. Minimum expected loss selects flat. This loss is dimensionless.
- FIFO consumes ten earlier shares and two own shares. Two own shares remain. The fill subtracts 199.98 plus a fee of 0.039996 from cash and adds two shares. Moving the four-share bid to the front gives a four-share fill. The stressed recorded scenario filled 19 of 1,536 requested shares and four of 64 orders received a partial fill. Those denominators answer different questions.
- The sorted, one-based residual rank is ceil(0.90 × 491) = 442. At lag one, 231/247 = 93.52% and 242/249 = 97.19% of test targets fell inside their intervals. Coverage counts describe these years and do not promise the same coverage in a new regime.
- For the European call, analytic delta is approximately 0.63683. At spot equal to strike the short call expires worthless, while the longer call still has positive time value at 20% volatility. Price units are per share. Annual theta and one-day finite differences need matching units.

## Technical interview questions

- Why can selecting a probability threshold raise macro F1 while lowering both accuracy and average decision utility?
- Which timeline would establish that a forecasting feature, its normalization and its target were available when a simulated order was submitted?
- How would a retained original-order ID change what you can infer about a passive fill from two identical visible-depth snapshots?
- How could calibration improve the forest Brier score while worsening the logistic score on the same holdout dates?
- What point-in-time information would you request before interpreting index-price forecasts as executable stock returns?
- Under what market and numerical assumptions would you trust a finite-difference Greek near expiry?

Medhansh Verma directed this AI-assisted project. Codex prepared the studies, exercises and worked checks. The independent assignments are for learners to implement and defend themselves.
