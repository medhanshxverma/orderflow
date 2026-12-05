# The Opening Cross

At 22 simulated milliseconds, OFX received an opening cross for 16 shares. Its submitted candidate prices of USD 99.99 and USD 100.01 each matched 16, left zero imbalance and sat one cent away from the USD 100 reference. The documented final tie-break selected USD 99.99. LUX and ARC settled 18 and 20 shares under the same rule. [Opening events and actual candidate tables](journal-evidence.json)

![Candidate volume bars are equal for the two prices at each venue, clearing 16, 18 and 20 shares](figures/opening-cross.svg)

## An independent boundary audit

A second program expanded each order into individual share tickets. For each price it enumerated eligible tickets, chose the price through four successive filters and paired the winners one share at a time. It compared every allocated buyer-seller pair against the kernel, first with the original input array and then with the array reversed while preserving explicit arrival priority. This separates input iteration order from time priority.

Four orders with three possible prices and two possible sizes yield 1,296 distinct books. Five references, including the exact midpoints between supplied levels, produce 6,480 cases and 12,960 input-order checks. All agreed.

| Condition | Cases |
|---|---:|
| No executable quantity | 560 |
| At least two prices tied on maximum positive volume | 2,520 |
| Imbalance filtering eliminated at least one tied candidate | 1,120 |
| Reference distance eliminated at least one remaining candidate | 1,216 |
| Lower-price tie-break still required | 328 |
| At least one order received a partial fill | 2,060 |

The rows count overlapping properties. These are exhaustive results inside a deliberately small four-order domain. Complex real opening and closing auctions have eligible order types and priority conditions beyond this model. The system's larger randomized tests separately exercise the existing continuous matcher. [Independent oracle](auction-audit.mjs) · [Audit output](auction-audit.json) · [Mechanism](../public/orbit/kernel-rules.mjs) · [Nasdaq cross overview](https://www.nasdaqtrader.com/Trader.aspx?id=OpenClose)

## Reproduce and learn

Run `node orbit/auction-audit.mjs`. Independently remove the fourth tie-break and reverse the candidate traversal order. Find a counterexample for which volume and imbalance remain correct while the execution price changes. Reintroduce the lower-price preference and check every allocated share's identifier. [Auction assignment](KERNEL_EXERCISES.md) · [Worked solution](KERNEL_SOLUTIONS.md)
