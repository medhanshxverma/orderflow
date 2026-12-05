"""OrderFlow loopback profiles. All fixed-width numeric fields are unsigned big-endian."""

from datetime import datetime, timezone
import re
import struct

SOH = b"\x01"
MAX_FRAME = 2048
NAMES = {
    8: "BeginString",
    9: "BodyLength",
    10: "CheckSum",
    35: "MsgType",
    34: "MsgSeqNum",
    49: "SenderCompID",
    56: "TargetCompID",
    52: "SendingTime",
    98: "EncryptMethod",
    108: "HeartBtInt",
    112: "TestReqID",
    11: "ClOrdID",
    41: "OrigClOrdID",
    55: "Symbol",
    54: "Side",
    38: "OrderQty",
    40: "OrdType",
    44: "Price",
    59: "TimeInForce",
    60: "TransactTime",
    37: "OrderID",
    17: "ExecID",
    150: "ExecType",
    39: "OrdStatus",
    151: "LeavesQty",
    14: "CumQty",
    6: "AvgPx",
    31: "LastPx",
    32: "LastQty",
    58: "Text",
    45: "RefSeqNum",
}


def utc():
    return datetime.now(timezone.utc).strftime("%Y%m%d-%H:%M:%S.%f")[:-3]


def fix(kind, seq, fields=(), inbound=True, timestamp=None):
    sender, target = ("ORBIT", "LAB") if inbound else ("LAB", "ORBIT")
    body = b"".join(
        f"{k}={v}".encode("ascii") + SOH
        for k, v in [
            (35, kind),
            (49, sender),
            (56, target),
            (34, seq),
            (52, timestamp or utc()),
            *fields,
        ]
    )
    head = b"8=FIX.4.4" + SOH + f"9={len(body)}".encode() + SOH + body
    return head + f"10={sum(head) % 256:03d}".encode() + SOH


def parse_fix(raw):
    if len(raw) > MAX_FRAME or not raw.endswith(SOH):
        raise ValueError("FIX frame length")
    fields, spans, offset = {}, [], 0
    for item in raw[:-1].split(SOH):
        tag, sep, val = item.partition(b"=")
        if (
            not sep
            or not re.fullmatch(rb"[1-9][0-9]{0,4}", tag)
            or not re.fullmatch(rb"[ -~]{1,128}", val)
        ):
            raise ValueError("FIX field syntax")
        k = int(tag)
        if k in fields:
            raise ValueError("duplicate tag")
        fields[k] = val.decode("ascii")
        spans.append([f"{k} {NAMES.get(k, 'Tag')}", offset, len(item) + 1, fields[k]])
        offset += len(item) + 1
    keys = list(fields)
    if keys[:3] != [8, 9, 35] or keys[-1:] != [10] or fields[8] != "FIX.4.4":
        raise ValueError("FIX header/trailer")
    if uint(fields[9], MAX_FRAME) != spans[-1][1] - spans[2][1]:
        raise ValueError("FIX body length")
    if (
        not re.fullmatch(r"[0-9]{3}", fields[10])
        or int(fields[10]) != sum(raw[: spans[-1][1]]) % 256
    ):
        raise ValueError("FIX checksum")
    if not {34, 49, 56, 52}.issubset(fields) or uint(fields[34]) == 0:
        raise ValueError("FIX standard header")
    try:
        datetime.strptime(
            fields[52], "%Y%m%d-%H:%M:%S.%f" if "." in fields[52] else "%Y%m%d-%H:%M:%S"
        )
    except ValueError:
        raise ValueError("FIX timestamp") from None
    return fields, spans


def uint(value, maximum=2**31 - 1):
    if not re.fullmatch(r"[0-9]{1,10}", value) or int(value) > maximum:
        raise ValueError("integer outside profile")
    return int(value)


def price(value):
    if not re.fullmatch(r"[0-9]{1,5}(?:\.[0-9]{1,4})?", value):
        raise ValueError("invalid decimal price")
    whole, _, frac = value.partition(".")
    return int(whole) * 10000 + int(frac.ljust(4, "0"))


def decimal(ticks):
    return f"{ticks // 10000}.{ticks % 10000:04}"


# (name, width). Positive width means unsigned integer, negative width means ASCII.
O = [
    ("UserRefNum", 4),
    ("Side", -1),
    ("Quantity", 4),
    ("Symbol", -8),
    ("Price", 8),
    ("TimeInForce", -1),
    ("Display", -1),
    ("Capacity", -1),
    ("Sweep", -1),
    ("CrossType", -1),
    ("ClOrdID", -14),
    ("AppendageLength", 2),
]
I = [("Locate", 2), ("Tracking", 2), ("Timestamp", 6)]
REF = [("OrderReference", 8)]
OUCH = {
    "O": O,
    "X": [("UserRefNum", 4), ("Quantity", 4), ("AppendageLength", 2)],
    "A": [
        ("Timestamp", 8),
        *O[:7],
        ("OrderReference", 8),
        *O[7:10],
        ("OrderState", -1),
        *O[10:],
    ],
    "C": [
        ("Timestamp", 8),
        ("UserRefNum", 4),
        ("Quantity", 4),
        ("Reason", -1),
        ("AppendageLength", 2),
    ],
    "E": [
        ("Timestamp", 8),
        ("UserRefNum", 4),
        ("Quantity", 4),
        ("Price", 8),
        ("Liquidity", -1),
        ("Match", 8),
        ("AppendageLength", 2),
    ],
    "J": [
        ("Timestamp", 8),
        ("UserRefNum", 4),
        ("Reason", 2),
        ("ClOrdID", -14),
        ("AppendageLength", 2),
    ],
}
ITCH = {
    "A": I + REF + [("Side", -1), ("Quantity", 4), ("Symbol", -8), ("Price", 4)],
    "E": I + REF + [("Quantity", 4), ("Match", 8)],
    "D": I + REF,
    "X": I + REF + [("Quantity", 4)],
}


def binary(schema, kind, values):
    if kind not in schema:
        raise ValueError("unsupported message")
    parts = [kind.encode("ascii")]
    for name, width in schema[kind]:
        v = values[name]
        if width > 0:
            if not 0 <= v < 1 << (8 * width):
                raise ValueError("numeric width")
            parts.append(v.to_bytes(width, "big"))
        else:
            v = v.encode("ascii")
            if len(v) > -width or not v.isascii():
                raise ValueError("field width")
            parts.append(v.ljust(-width, b" "))
    return b"".join(parts)


def unpack(schema, raw):
    kind = raw[:1].decode("ascii")
    if kind not in schema or len(raw) != 1 + sum(abs(w) for _, w in schema[kind]):
        raise ValueError("binary type or length")
    values, spans, start = {"Type": kind}, [["Type", 0, 1, kind]], 1
    for name, width in schema[kind]:
        part = raw[start : start + abs(width)]
        if width < 0 and not re.fullmatch(rb"[ -~]+", part):
            raise ValueError("non-ASCII field")
        val = (
            int.from_bytes(part, "big")
            if width > 0
            else part.decode("ascii").rstrip(" ")
        )
        values[name] = val
        spans.append([name, start, len(part), str(val)])
        start += len(part)
    return values, spans


def enter(ref, side, qty, px):
    return binary(
        OUCH,
        "O",
        dict(
            UserRefNum=ref,
            Side=side,
            Quantity=qty,
            Symbol="ORBT",
            Price=px,
            TimeInForce="0",
            Display="Y",
            Capacity="A",
            Sweep="N",
            CrossType="N",
            ClOrdID=str(ref),
            AppendageLength=0,
        ),
    )


def soup(payload, inbound=True):
    # SoupBinTCP data-packet framing only. No login/heartbeat/recovery session.
    return struct.pack(">H", len(payload) + 1) + (b"U" if inbound else b"S") + payload


def receive(stream):
    first = stream.read(1)
    if not first:
        return None
    if first == b"8":
        header = first + until(stream, 24)
        if header != b"8=FIX.4.4" + SOH:
            raise ValueError("begin string")
        length = until(stream, 12)
        if not re.fullmatch(rb"9=[1-9][0-9]{0,3}\x01", length):
            raise ValueError("framing length")
        size = int(length[2:-1])
        if len(header) + len(length) + size + 7 > MAX_FRAME:
            raise ValueError("frame limit")
        return "FIX", header + length + exact(stream, size + 7)
    size = int.from_bytes(first + exact(stream, 1), "big")
    if not 2 <= size <= MAX_FRAME:
        raise ValueError("frame limit")
    return "OUCH", size.to_bytes(2, "big") + exact(stream, size)


def exact(stream, size):
    data = stream.read(size)
    if len(data) != size:
        raise ValueError("truncated frame")
    return data


def until(stream, limit):
    out = bytearray()
    for _ in range(limit):
        out += exact(stream, 1)
        if out[-1] == 1:
            return bytes(out)
    raise ValueError("header field length")
