# Anatomy of a Market Event

At simulated time 74 ms, LUX matched four shares of institutional buy order 21 against maker sell order 13 at USD 100.00. The institutional participant learned of the fill at 77 ms. Those three milliseconds matter. A simulated decision in between would still use the previously delivered holdings. [Machine-readable trace](journal-evidence.json)

![Nine recorded stages of institutional buy order 21, with logical event IDs and simulated times](figures/market-event.svg)

| Simulated ms | Event | Observation |
|---:|---|---|
| 50 | e166 | LUX samples its continuous book. |
| 52 | e179 | The consolidator receives the LUX quote. |
| 55 | e188 | A consolidated snapshot is published. |
| 59 | e209 | The institution receives that snapshot. |
| 70 | e239, e240 | The agent decides and sends its buy child. |
| 74 | e258, e260 | LUX receives the order and records trade t5. |
| 77 | e275 | The buyer receives its execution update. |

The quote is already 20 ms old at decision time. Engine sequence 10 belongs to the LUX C++ instance, command 6. Scheduler sequence 204 belongs to the simulated economy. Canonical event e260 identifies the ledger transaction in branch main of session orbit-1579. The trade cites the command's arrival, its engine acceptance and the resting order's earlier lifecycle. The figure selects one documented information path among those antecedents. Intervening unrelated scheduler events remain in the event archive.

The ledger posted USD 400 of gross principal and USD 0.08 in commissions on each side. Eight cents per participant follows the venue's two-basis-point fee at this price and quantity. A timing profile of the host computer would answer a different question about runtime overhead.

## Reproduce and learn

Run `node orbit/journal-evidence.mjs`. Follow each explicit parent ID backward from e260 and then use trade ID t5 to find the later report. As a debugging exercise, remove the report delivery in a local copy and compare observed inventory with the authoritative inventory. The first discrepancy becomes visible at a later participant decision even though the execution was correctly booked. [Trace extraction](journal-evidence.mjs) · [Kernel exercises](KERNEL_EXERCISES.md) · [Worked checks](KERNEL_SOLUTIONS.md)
