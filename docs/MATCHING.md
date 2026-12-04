# Single-instrument continuous exchange contract
Each session handles one synthetic instrument. Prices are integer ten-thousandths, valid from 100 through 100,000,000 inclusive, on a 100-unit tick. Quantity is 1–1,000,000 shares. Order IDs and command IDs are positive and unique within the session. Native and WASM share the same limits. Each bounded session accepts up to 4,096 commands and 2,048 distinct admitted order IDs. Start a new session explicitly at capacity. No clock or randomness inside matching.
 
Best opposing price first, then arrival priority. Trade at the resting price. Resting partial fills retain priority. Any unfilled market or IOC residual expires. FOK preflights the entire eligible opposite quantity, including reserve. Post-only crossing instructions reject. Iceberg reserve replenishes up to its peak at the tail of the level after displayed quantity is depleted. FOK may sweep through successive replenishments. All shares of the incoming order may aggress before its residual rests.
 
Replace specifies new remaining quantity and price. A same-price reduction retains priority and caps the displayed slice. An increase or price change re-enters with new priority and can cross. Terminal IDs remain unavailable; cancel or replace of terminal/unknown IDs reject. Rejected new instructions do not reserve order IDs. A repeated identical command ID returns the original disposition without new events; conflicting content rejects. Halt/resume are sequenced; while halted new/replace reject but cancel is allowed. Self-trade prevention is disabled in this anonymous single-instrument teaching venue. No participant identity is inferred.
 
Order, event and priority sequences are session-local. Bounded order counts and per-order quantity bound total depth at 2,048,000,000. An iceberg may have at most 32 slices at admission or replacement. This caps replenishment work per order. Individual fill notionals fit signed 64-bit arithmetic at these limits. The engine returns a vector of ordered events per command. In the worker, a session has a 150,000-event archive budget. Failed imports retain the prior session, and a failed submission batch restores its pre-batch command prefix. Snapshots use versioned command prefixes to restore state, including terminal identities and command deduplication. This is replay-based recovery with linear restore time.

## Wire protocol and state inspection

A native line has eight fields. Parse errors (including an integer that cannot fit its field) halt the input stream with exit code 2. Validly encoded financial instructions receive one JSON result, even when rejected. See [the fixture](../tests/fifo.commands).

| Field | Encoding |
|---|---|
| Command ID and order ID | Signed 64-bit positive decimal values. Zero is permitted as the unused order reference in a halt/resume command. JSON renders IDs as decimal strings; the browser validates them and passes BigInt to the engine. |
| Operation | 0 limit, 1 market, 2 cancel, 3 replace, 4 halt, 5 resume |
| Side | 0 buy, 1 sell |
| Price and quantity | Signed 32-bit wire values validated against the narrower venue contract. Market orders carry price zero. |
| Time in force | 0 GTC, 1 IOC, 2 FOK, 3 post-only. Market GTC is accepted as a market instruction with expiry of its remainder. |
| Peak | Zero hides no shares. A positive peak selects an iceberg limit/GTC order; at most 32 display slices per instruction. |

Field order is **command ID, operation, order ID, side, price, quantity, TIF, peak**. Cancel uses only the two IDs and operation. Replace supplies the side of the original order, new price, new remaining quantity, GTC and zero peak. It preserves the existing iceberg's peak. Rejections consume a valid new command ID up to capacity. Invalid command IDs, conflicting retries and capacity failures do not enter the receipt map.

For each event, the sequence is its session-local event ID and logical timestamp. For a trade it also uniquely keys the execution. A trade's `id` is the incoming order, `other` the resting order, `qty` the matched shares, `price` the maker price and `remaining` the incoming remainder. The book array follows admission order; sort by side, price, then ascending priority to display price-time rank. `shown` is displayed quantity and `remaining` includes reserve. The simulator assigns no civil-time timestamp. Historical feed timestamps are separate.

## Complexity and ownership

The baseline owns orders in a growable vector and owns one std::list node per displayed order. Map levels own the queues. Admission slots survive vector relocation. Stored list iterators refer to individual queue nodes and cease to be usable immediately after unlinking. The intrusive variant stores predecessor and successor slots in a separate contiguous array and keeps head/tail slots in the price maps. Slots remain associated with a logical order until the session ends. This bounded design never reuses a terminal ID.

Let L be occupied levels and N be admitted orders. Hash-based command and order lookup are average O(1), worst O(N) under collisions. Locate or remove a price level in O(log L), unlink an identified list node or pair of links in O(1). Best quote lookup uses the map endpoints. A taker touching F displayed slices costs O(F log L) in the worst case, plus O(log L) to rest. A FOK preflight scans up to N order records. Current snapshot encoding scans up to N orders and emits the resting rows. UI aggregation groups the resulting visible shares. The independent oracle scans all records for the best eligible order on each execution.

Semantic rejections leave the order book unchanged. Native allocation failure is process-fatal in the CLI. The WASM memory limit is 64 MiB. Both allocations and the caller's event archive need resource budgets. The worker replaces an instance after a failed submission batch or stages a new instance for restore; it serializes requests. An out-of-memory process failure requires restoration from the caller's last successful snapshot.

## Typed C++ library interface

Include engine/exchange.hpp for typed tickets. Price and quantity are distinct compile-time types, as are command, order, trade and instrument IDs. Each Exchange owns its instrument and session, and its typed operations invoke the same matcher as the wire endpoints. The execution view exposes logical time, trade ID and taker status immediately after that fill. A later expiry can change an IOC or market order’s final status. [Runnable example](../tests/library.cpp)

## Version 0.2 native stream

The optional continuous native venue uses monotone logical IDs, independent bounded receipt and terminal archives, and reusable internal slots. Its durable entry point acknowledges after commit. The original limits and retry contract still apply to the guest venue. [Continuous contract, ownership and recovery](CONTINUOUS.md)
