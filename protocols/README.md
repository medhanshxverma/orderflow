# From an order packet to a durable receipt

The Protocol Lab uses local TCP clients, two independent synthetic ORBT venue sessions, the native C++ matcher and a feed consumer. A visitor can select a recorded message, highlight its bytes and trace its order and command. The media contain original synthetic application payloads. They contain no customer data, venue connection credentials or captured exchange traffic.

## Reproduce

From the repository root, use Python 3.11+ with SQLite development/runtime support and a C++20 compiler. These studies create ephemeral loopback listeners, start a local matcher and remove their temporary databases when they finish.

```sh
make native
python3 protocols/test_protocols.py
python3 protocols/study.py
python3 protocols/profile_study.py
python3 protocols/checkpoints.py
python3 protocols/native_interruptions.py
python3 protocols/partition.py
```

The first study writes the public JSON and raw CSV. The others write their named JSON evidence files beside this document. Rerunning a timing study replaces those measurements. The optional DOM test uses jsdom 29 and runs with `node protocols/test_view.mjs` when jsdom is available to Node. The private notebook test instructions are in the [private runbook](../institution/README.md).

[Eight hands-on exercises](CURRICULUM.md) · [Separate worked solutions](SOLUTIONS.md)

## Adapter boundaries

| Adapter | Supported path | Session and financial boundary |
|---|---|---|
| FIX 4.4 tag-value | Logon A, Logout 5, Heartbeat 0, Test Request 1, New Order Single D, Cancel F, Cancel/Replace G, Execution Report 8, selected session/business-error Reject 3 | Numeric ClOrdIDs, ORBT, one account, visible day limits, no commission. Ordinary client and venue IDs, standard sequence, timestamp, BodyLength and CheckSum are validated. The FIX financial messages use the established 4.4 vocabulary to exercise an existing matcher. |
| Nasdaq OUCH 5.0, October 2025 specification | Enter O, full Cancel X, Accepted A, Executed E, Canceled C, selected Rejected J | Four-decimal unsigned price, strictly increasing new UserRefNum, right-padded fields, visible continuous day orders, zero appendages. Replacement, partially reducing cancels and optional order attributes are outside this profile. |
| SoupBinTCP 4.10 data frames | Two-byte big-endian length, U client data, S venue data | Only the data envelope is implemented. Local reconnection uses the gateway's own receipt policy. There is no Soup login or server-sequence replay negotiation. |
| Synthetic TotalView-ITCH 5.0 | Add A, Execute E, Reduce X, Delete D | Every resting entry receives a fresh market-data reference. A native reprice emits a delete followed by a fresh add if a residual rests. Executions publish the maker reference and the native event sequence as match number. Queue-priority and participant-specific details stay on the venue. |
| Local UDP envelope | Unsigned 64-bit sequence, 16-bit payload length, one ITCH payload per datagram | One instrument, deterministic simulated ITCH timestamps starting at 09:30. The archive retransmits requested missing suffixes in the controlled experiment. Replay negotiation across another live host, auction publication, off-book prints and ITCH exchange licensing feeds are outside the experiment. |

FIX orders include a standard header with tags 8, 9, 35, 49, 56, 34, 52 and trailer 10. D/G require tags 11, 55, 54, 38, 40=2, 44 and 60. G/F reference the most recent accepted client identity with 41. F requires 11, 41, 55, 54 and 60. Omitted time in force and 59=0 both map to the single-session day limit. Replace quantity denotes total order size, including prior executions. The profile reports both sides of a fill to the single simulated account. Average fill price is truncated to four decimals. An inbound heartbeat has no response. Test requests receive a heartbeat echo. The gateway validates Logon parameters 98=0 and 108=30. Idle timeout uses a fixed three-second socket timeout for the bounded harness. Scheduled heartbeats, ResendRequest, gap fill, PossDupFlag and exchange-grade FIX application rejects are unimplemented.

Within a live gateway, the last 128 exact FIX messages and 128 OUCH requests retain their original replies. A retry reuses those bytes without matching again. A changed request at the same retained key closes the connection. A FIX reconnect logs on at the next sequence, then may repeat an exact retained request. A frame is limited to 2,048 bytes, a venue processes at most 2,040 native commands, and its application sample log is bounded. The venue owns one active TCP session at a time. Backpressure uses synchronous socket writes, a bounded send buffer and a timeout. The tests exercise partial input, split writes and a genuinely blocked TCP writer whose slow reader drains the entire stream.

The bounded protocol venue commits the command and resulting native frame to SQLite FULL before sending any order acknowledgment. A storage refusal stops further submissions. Its test database is newly created for each run. Durable TCP session resumption across a gateway process crash is outside this adapter. The separate continuous native journal below tests process recovery. Neither this gateway nor the static visitor interface exposes exchange connectivity or a broker control.

## Recorded path

The FIX recording establishes the session from a separately encoded logon fixture, posts an ask, crosses it for two shares, reduces its total size, reprices the remainder, cancels it and reconnects. The other client submits an OUCH ask, partially fills it, rests another ask, cancels the first and receives a rejection for a bad tick. It repeats the cancellation after reconnect. The sample includes 44 distinct recorded request, response and feed messages. An exact cached retry has no new publication. FIX and OUCH sessions here have distinct books. Native event and order identifiers are scoped to their session.

After each of nine committed commands, the Python consumer's reference, side, price and displayed size matched the native book. The historical C++ decoder independently consumed all six FIX-derived and four OUCH-derived ITCH payloads in strict mode, ending with zero and one open order respectively. Each actual UDP exercise produced one duplicate and two gap observations, then repaired the feed to the same final displayed book. Synthetic ITCH timestamps use the simulator clock. The TCP capture shows elapsed host monotonic time from venue startup. OUCH report timestamps use nanoseconds since UTC midnight in this profile.

The separate two-instrument experiment severed the ALPHA TCP connection after commit and before replying. A $54 ALPHA cash reservation survived. An attempted $54 BETA reservation failed against $46 available, while a $36 BETA reservation succeeded through the still-connected instrument. The restarted gateway returned the original ALPHA receipt on retry. Final cash availability returned to $100 after both cancels. All processes shared one host and a SQLite authority. This experiment establishes instrument-link isolation under the exercised failures. Host-loss tolerance, consensus and cross-venue clearing require other evidence. [Six recorded states](partition-results.json) · [Earlier sustained and corruption study](../institution/evidence/RELIABILITY_V2.md)

## What the measurements cover

[Complete-system timings and profiling](ACKNOWLEDGMENT.md) · [Checkpointing, retention and crash recovery](CHECKPOINTS.md) · [500 raw observations](../public/data/orbit-latency.csv) · [Packet fields and traces](../public/data/orbit-protocol.json)

Read a price at OUCH payload offset 18, then add the three-byte Soup envelope to find the corresponding byte selection in the Inspector. Follow its native command to a feed execution and compare the maker reference with the order-entry identifier. Predict the highest applied UDP sequence after delivery of 1, 1, 4, 3, then inspect the four decisions. For the checkpoint study, leave an iceberg partly displayed before publication, restore it, and check which order fills next at the same level.

## Sources and independent checks

- FIX Trading Community defines the tag-value octet counts, field delimiter and trailer calculation. The independent Logon fixture was generated with simplefix 1.0.17 using the specified sender, target, sequence and timestamp. Only the synthetic generated bytes are distributed. [TagValue standard](https://fixtrading.org/packages/fix-tagvalue-encoding/) · [FIX session layer](https://www.fixtrading.org/wp-content/uploads/download-manager-files/FIX_Session_Layer_June_2020.pdf) · [Independent fixture](fix-fixture.json)
- Nasdaq publishes the OUCH 5.0 offsets, widths, data types, and order-entry/report vocabulary. The tests independently pack the normal 47-byte Enter payload and decode executions with Python struct. [Official OUCH 5.0](https://www.nasdaqtrader.com/content/technicalsupport/specifications/TradingProducts/OUCH5.0.pdf) · [Official SoupBinTCP 4.10](https://www.nasdaqtrader.com/content/technicalsupport/specifications/tradingproducts/SoupBinTCP41.pdf)
- Nasdaq publishes the ITCH 5.0 payload layouts used by the original publisher and the independently maintained historical consumer. The lab's UDP sequence envelope is project-specific. [Official TotalView-ITCH 5.0](https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/NQTVITCHSpecification.pdf) · [Historical implementation](../history/itch.cpp)
