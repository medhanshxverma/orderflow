"""Fetch two complete FI-2010 fold-one ZIP members from an official bounded prefix."""
import argparse
import binascii
import hashlib
import json
import struct
import subprocess
import zlib
from pathlib import Path

RECORD = "73eb48d7-4dbc-4a10-a52a-da745b47a649"
ARCHIVE_SIZE = 1_864_361_899
BUDGET = 160 * 1024 * 1024
NAMES = {"Train_Dst_Auction_ZScore_CF_1.txt", "Test_Dst_Auction_ZScore_CF_1.txt"}
ROOT = Path(__file__).resolve().parents[1]


def acquire(folder):
    folder = folder.resolve()
    if folder == ROOT or ROOT in folder.parents:
        raise ValueError("choose a private directory outside the repository")
    folder.mkdir(parents=True, exist_ok=True)
    payload = json.dumps({"cr_id": RECORD, "file": "/published/BenchmarkDatasets/BenchmarkDatasets.zip"})
    auth = subprocess.check_output(["curl", "-fsS", "--max-time", "20", "-H", "Content-Type: application/json",
                                    "--data-binary", payload, "https://etsin.fairdata.fi/api/v3/download/authorize"])
    url = json.loads(auth)["url"]
    # Pass the short-lived official URL via stdin. Keep it out of files and process lists.
    import urllib.parse
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or parsed.hostname != "download.fairdata.fi" or any(c in url for c in '\n\r"\\'):
        raise ValueError("unexpected download URL")
    proc = subprocess.Popen(["curl", "-fsS", "--max-time", "240", "--config", "-"],stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    proc.stdin.write(('url = "' + url + '"\n').encode()); proc.stdin.close()
    offset = 0
    output = {}
    try:
        def read(size):
            nonlocal offset
            if offset + size > BUDGET:
                raise ValueError("compressed prefix exceeds budget")
            data = proc.stdout.read(size)
            if len(data) != size:
                raise ValueError("truncated ZIP prefix")
            offset += size
            return data
        while len(output) < 2:
            sig, _, flags, codec, _, _, crc, compressed, size, n, x = struct.unpack("<4s5H3I2H", read(30))
            if sig != b'PK\x03\x04' or flags & 9:
                raise ValueError("unexpected ZIP header")
            name = read(n).decode("ascii").split("/")[-1]; read(x)
            if name not in NAMES:
                while compressed:
                    chunk = min(compressed, 65536); read(chunk); compressed -= chunk
                continue
            if codec != 8 or size > BUDGET:
                raise ValueError("invalid ZIP member")
            decoder = zlib.decompressobj(-15); actual_crc = 0; total = 0; sha = hashlib.sha256()
            tmp = folder / (name + ".partial")
            try:
                with tmp.open("wb") as out:
                    while compressed:
                        chunk = min(compressed, 65536)
                        raw = decoder.decompress(read(chunk), size-total+1); compressed -= chunk
                        total += len(raw)
                        if total > size:
                            raise ValueError("inflated member exceeds declared size")
                        sha.update(raw); actual_crc = binascii.crc32(raw, actual_crc); out.write(raw)
                if (actual_crc, total, decoder.eof) != (crc, size, True):
                    raise ValueError("ZIP integrity check failed")
                tmp.replace(folder/name)
            finally:
                tmp.unlink(missing_ok=True)
            output[name] = {"bytes": size, "crc32": f"{crc:08x}", "sha256": sha.hexdigest()}
        print(json.dumps({"source": RECORD,"compressedPrefixBytesConsumed":offset,"members":output}, indent=2))
    finally:
        proc.terminate(); proc.stdout.close(); proc.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("private_folder", type=Path)
    acquire(parser.parse_args().private_folder)
