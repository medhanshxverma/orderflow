# An Artificial Economy

A synthetic market with ten participants settled 330 shares in 55 trades during one seeded day. Three independent C++ continuous books shared participant accounts. Opening and closing auction trades passed through the same settlement ledger. Both fees and unfilled orders mattered. Four instructions were rejected and the institutional buyer finished with five shares left to buy. [Recorded experiment](journal-evidence.json)

![Stacked bars show actual executed shares at OFX, LUX and ARC in each 20-millisecond interval](figures/artificial-economy.svg)

## Read the day

The first group of fills at 22 simulated milliseconds is the opening auction. The closing auction occurs at 420 ms. The scheduler finishes at 423 ms after pending reports drain. A bar's horizontal position measures simulated time. Its height counts shares traded once per bilateral execution.

| Venue | Executions | Shares |
|---|---:|---:|
| OFX | 10 | 76 |
| LUX | 20 | 125 |
| ARC | 25 | 129 |

Market makers quote using inventory they have learned through delivered reports. Order-flow decisions occur on each agent's own clock. The gateway independently reserves funds against the authoritative account as messages enter transit. This separation lets two simulated participants have different information about the same venue while the venue still settles both sides consistently.

The institutional agent's default TWAP order filled 51 of 56 shares. Its fee and opportunity-cost-adjusted shortfall was USD 3.3995. Another seed or execution schedule can change both costs and completion. The opening and closing volume peaks partly reflect the configured paired seeding at each auction. This artificial intraday pattern cannot establish a historical-market pattern.

## Reproduce and learn

Run `node orbit/headless.mjs --events /tmp/orbit-day.ndjson`. Sum `quantity` over events whose type is `trade`. Adding both participant execution histories counts the same shares twice. The independent test reconstructs every account from buyer ID, seller ID, shares, price and fee before comparing the resulting balances with the ledger. [Simulation code](../public/orbit/kernel.mjs) · [Independent settlement check](verify-kernel.mjs) · [Assignment and worked check](KERNEL_SOLUTIONS.md)
