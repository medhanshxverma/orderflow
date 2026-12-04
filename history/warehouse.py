"""Create a local analytical DuckDB file and normalized Parquet tables for a replay."""
import argparse
import json
import shutil
import tempfile
from pathlib import Path
import duckdb


def export(tape_path, destination):
    root = Path(__file__).resolve().parents[1]
    destination = destination.resolve()
    if destination == root or root in destination.parents or destination.exists():
        raise ValueError("select a new local directory outside the source repository")
    if tape_path.stat().st_size > 8_388_608:
        raise ValueError("use a bounded replay under 8 MiB")
    tape = json.loads(tape_path.read_bytes())
    if tape.get("version") != 1 or not 1 <= len(tape["frames"]) <= 4096:
        raise ValueError("unsupported replay version or size")
    temp = Path(tempfile.mkdtemp(dir=destination.parent))
    try:
        with duckdb.connect(str(temp / "history.duckdb")) as db:
            db.execute("CREATE TABLE provenance(source VARCHAR, symbol VARCHAR, synthetic BOOLEAN, price_scale BIGINT)")
            db.execute("INSERT INTO provenance VALUES (?,?,?,?)", [tape["source"],tape["instrument"],tape["synthetic"],tape["priceScale"]])
            db.execute("CREATE TABLE events(event_index INTEGER PRIMARY KEY, elapsed_ms DOUBLE, session_ns BIGINT, kind VARCHAR, side VARCHAR, price BIGINT, quantity BIGINT, source_row BIGINT, order_ref VARCHAR, source_seconds VARCHAR)")
            db.execute("CREATE TABLE depth(event_index INTEGER, side VARCHAR, level INTEGER, price BIGINT, shares BIGINT, PRIMARY KEY(event_index,side,level))")
            db.execute("BEGIN TRANSACTION")
            for index, frame in enumerate(tape["frames"]):
                if frame["index"] != index:
                    raise ValueError("invalid event numbering")
                db.execute("INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?,?)", [index,frame["t"],frame.get("sessionNs"),frame["kind"],frame.get("side"),frame.get("price"),frame.get("quantity"),frame.get("sourceRow"),frame.get("orderRef"),frame.get("sourceSeconds")])
                for side in ("bids","asks"):
                    rows = [(index,side,l,p,q) for l,(p,q) in enumerate(frame[side],1)]
                    if rows: db.executemany("INSERT INTO depth VALUES (?,?,?,?,?)", rows)
            db.execute("COMMIT")
            for table in ("events","depth","provenance"):
                db.table(table).write_parquet(str(temp / (table+".parquet")),compression="zstd")
            counts = dict(db.execute("SELECT kind, COUNT(*) FROM events GROUP BY kind ORDER BY kind").fetchall())
        temp.rename(destination)
        return counts
    finally:
        if temp.exists(): shutil.rmtree(temp)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tape",type=Path); parser.add_argument("new_private_directory",type=Path)
    args = parser.parse_args()
    print(json.dumps(export(args.tape,args.new_private_directory)))
