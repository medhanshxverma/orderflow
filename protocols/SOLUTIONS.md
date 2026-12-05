# Worked solutions for the systems lab

## 1. Binary order

The 47-byte OUCH Enter payload starts with type at 0, reference at 1, side at 5, quantity at 6 and price at 18. The captured Soup data frame places those fields at 3, 4, 8, 9 and 21. Its two-byte prefix declares 48 following bytes, comprising U and the 47-byte payload. Total wire frame length is 50. The first OUCH ask uses reference 201, quantity nine and unsigned price 1,000,000. Four implied decimal places make that $100.0000. Eight price bytes occupy payload offsets 18 through 25 inclusive. [Official layout and implemented boundaries](README.md)

## 2. Framing

One possible reader in Python collects exactly the requested number of bytes and treats an early close as truncation. The exercise's caller has already selected the inbound OUCH profile.

```python
def exact(reader, n):
    data = bytearray()
    while len(data) < n:
        part = reader.read(n - len(data))
        if not part:
            raise ValueError("truncated packet")
        data.extend(part)
    return bytes(data)

def read_packet(reader):
    first = reader.read(1)
    if not first:
        return None
    length = int.from_bytes(first + exact(reader, 1), "big")
    if not 2 <= length <= 2048:
        raise ValueError("invalid packet length")
    packet = exact(reader, length)
    if packet[:1] != b"U":
        raise ValueError("unexpected packet type")
    return packet[1:]
```

The application decoder must still validate the OUCH type, exact message width and per-field limits. With a buffered blocking socket reader, the implemented gateway delegates gathering a requested count to that reader. A raw unbuffered socket can return fewer bytes at any time. [Framing tests](test_protocols.py)

## 3. Session and order identities

The independent fixture has a body length of 63 and a CheckSum of 050. Count bytes from the start of tag 35 through the SOH immediately before tag 10. Sum all bytes from tag 8 up to, and excluding, tag 10, take modulo 256 and format with three digits. FIX G with ClOrdID 103 references 101, reduces the target total quantity to five, and leaves three after two previously filled shares. The subsequent repricing uses ClOrdID 104 and OrigClOrdID 103 while the native order remains 101. The two OUCH E reports describe each side of a shared match, with distinct user references. A retained exact retry returns the saved response bytes with zero further native events or commits. [Wire fixture](fix-fixture.json) · [Receipt tests](test_protocols.py)

## 4. Feed reconstruction

The first FIX-derived A adds six shares at $100. E removes two. X removes one more. The reprice deletes the old feed reference and adds four shares at $101 using a new reference because the replacement total is six and two had already traded. D removes those four. The final book is empty. With delivery 1, 1, 4, 3, only the first event applies. The second is a duplicate and the last two both reveal gaps while high-water remains one. Retransmitting the suffix from 2 applies each missing message in sequence. One OUCH-derived order survives its separate recording. [Feed implementation](feed.py) · [Independent decoder](../history/itch.cpp)

## 5. Financial consequence of a missing acknowledgment

The six-share ALPHA bid reserves $54 and leaves $46 available. BETA refuses a $54 request, then accepts a $36 one, leaving $10 available. The restart and ALPHA retry return the previously recorded outcome. Each shard remains at sequence one. Canceling both advances both to sequence two and releases all $100. TCP acknowledgment describes delivery of stream bytes. This experiment's application acknowledgment identifies a native outcome after the application committed its journal transaction. A disconnected client can be uncertain even when its order has already reserved cash. [State-by-state record](partition-results.json)

## 6. Time and cost

Resting FIX median was 12.74 ms and nearest-rank p99 was 25.91 ms. Crossing OUCH median was 12.10 ms and p99 was 28.90 ms. For 125 sorted observations, nearest-rank p99 selects element 124 when counting from one. The slowest resting FIX order was run 1, order 112, totaling 55.85 ms. About 50.29 ms fell inside the durable commit interval. The largest instrumented Python self-time routine in the separate codec profile was FIX parsing. It did not include the socket and SQLite transaction. Grouping eight inserts amortized a fixed commit cost across multiple rows. Waiting for a group to form may also delay its first order. The TCP study used per-command commits throughout. [Measurements and methodology](ACKNOWLEDGMENT.md)

## 7. Journal and queues

Recover side, price, remaining, displayed amount, peak and priority for every active order, together with the matching counters, halt state and ID watermarks. Rebuild each side/price queue in increasing priority. The archive and receipt FIFO preserve terminal lookups and the retained retry/conflict contract. The original slot order and free-slot stack preserve deterministic ordering of later state responses. An interrupted uncommitted prune rolls back with its unpublished state checkpoint, leaving the acknowledged prefix recoverable. A retained exact retry returns its prior status with empty events. A changed command under its retained ID conflicts. An identity older than the retained window returns outside-window. Median recovery time changed from 21.94 to 7.31 ms. Median storage changed from 90,112 to 32,768 bytes, with about 2.8% additional median write time. [Recovery report](CHECKPOINTS.md)

## 8. Limits of the experiment

All measured orders used loopback on one Apple M5, a host monotonic clock, one active TCP client and a synchronous FULL SQLite commit. Ten protocol runs produced 500 post-warm-up order observations. The interruption and corruption tests demonstrate restoration of the tested acknowledged prefix and queue/retry behavior at specific process boundaries. An OS process exit leaves the storage stack and machine available. Testing physical disk loss would require an independently controlled fault domain, recoverable replicas, a durable external reference of acknowledged work and a defined recovery target. The raw evidence supports no quantitative cross-host latency or availability estimate. [Recorded controls](checkpoint-results.json)
