"""Acquire hash-pinned private samples and emit reproducible aggregate validation results."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zlib

from independent_depth import compare_lobster_layers, verify_itch
from lobster import process

HERE = Path(__file__).resolve().parent
SOURCES = json.loads((HERE / "v02_sources.json").read_text())


def checked(data, length, sha):
    if len(data) != length or hashlib.sha256(data).hexdigest() != sha:
        raise ValueError("input size or SHA-256 differs from manifest")
    return data


def save_or_verify(path, data):
    if path.exists():
        if path.read_bytes() != data:
            raise ValueError(f"existing private input differs: {path.name}")
    else:
        with path.open("xb") as destination:
            destination.write(data)


def framed_prefix(compressed):
    limit = 64 * 1024 * 1024
    data = zlib.decompressobj(31).decompress(compressed, limit)
    if len(data) == limit:
        raise ValueError("prefix exceeds decompressed budget")
    offset = 0
    while offset + 2 <= len(data):
        size = int.from_bytes(data[offset:offset+2], "big")
        if not 11 <= size <= 1024:
            raise ValueError("invalid ITCH frame size")
        if offset + size + 2 > len(data):
            break
        offset += size + 2
    return data[:offset], len(data) - offset


def acquire(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for spec in SOURCES["nasdaq"] + SOURCES["lobster"]:
        source = folder / spec["file"]
        if source.exists():
            data = source.read_bytes()
        else:
            command = ["curl", "-fsSL", "--max-time", "120", "--max-filesize", str(spec["bytes"])]
            if "framedFile" in spec:
                command += ["--range", f"0-{spec['bytes'] - 1}"]
            data = subprocess.check_output([*command, spec["url"]])
        checked(data, spec["bytes"], spec["sha256"])
        save_or_verify(source, data)
        if "framedFile" in spec:
            frames, remainder = framed_prefix(data)
            checked(frames, spec["framedBytes"], spec["framedSHA256"])
            if remainder != spec["discardedTrailingBytes"]:
                raise ValueError("incomplete final-frame size changed")
            save_or_verify(folder / spec["framedFile"], frames)


def check_input(path, size, sha):
    checked(path.read_bytes(), size, sha)


def analyze(folder, decoder, jobs):
    nasdaq = {}
    for spec in SOURCES["nasdaq"]:
        path = folder / spec["framedFile"]
        check_input(path, spec["framedBytes"], spec["framedSHA256"])
        summary = json.loads(subprocess.check_output([decoder, path, "--strict"]))
        independent = verify_itch(path, decoder)
        for counts in independent["bySymbol"].values():
            for key in ("displayEvents", "orderRecordsCompared", "depthCellsCompared"):
                counts.setdefault(key, 0)
        if summary["frames"] != independent["frames"]:
            raise ValueError("independent frame count differs")
        nasdaq[spec["date"]] = {**summary, "nativeUnmatchedReferences": 0, "independent": independent}
    paths = [folder / item["file"] for item in SOURCES["lobster"]]
    for path, spec in zip(paths, SOURCES["lobster"]):
        check_input(path, spec["bytes"], spec["sha256"])
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        lobster = {path.stem: dict(result) for path, result in zip(paths, pool.map(process, paths))}
    for counts in lobster.values():
        counts.setdefault("subNanosecondSourceRows", 0)
    layers = compare_lobster_layers(folder / "AAPL-10.zip", folder / "AAPL-30.zip")
    return {"schemaVersion": 2, "inputs": "v02_sources.json", "checkpointIntervalFrames": 8192,
            "nasdaq": nasdaq, "lobster": lobster, "aaplLayerComparison": layers}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("fetch", "analyze"))
    parser.add_argument("private_directory", type=Path)
    parser.add_argument("--decoder", type=Path)
    parser.add_argument("--jobs", type=int, default=2, choices=range(1, 5))
    opts = parser.parse_args()
    folder = opts.private_directory.resolve()
    if folder.is_relative_to(HERE.parent):
        parser.error("choose a private data directory outside the repository")
    if opts.action == "fetch":
        acquire(folder)
        return
    if not opts.decoder:
        parser.error("--decoder is required for analysis")
    result = analyze(folder, opts.decoder.resolve(), opts.jobs)
    print(json.dumps(result, indent=2, sort_keys=True))
    failures = any(r["independent"][k] for r in result["nasdaq"].values() for k in
                   ("unmatchedSelectedReferences", "orderRecordMismatches", "depthCellMismatches"))
    failures |= any(r["levelMismatches"] for r in result["lobster"].values())
    failures |= bool(result["aaplLayerComparison"]["stateMismatches"])
    sys.exit(int(failures))


if __name__ == "__main__":
    main()
