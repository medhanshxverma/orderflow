"""Single-writer durable command stream. Each output follows its SQLite commit."""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
GENESIS = bytes(32)


def digest(previous, command, frame):
    return hashlib.sha256(previous + command.encode('ascii') + b'\n' + frame.encode('ascii')).digest()


def exchange(engine, line):
    engine.stdin.write(line + '\n')
    engine.stdin.flush()
    result = engine.stdout.readline()
    if not result:
        raise RuntimeError('matcher stopped before acknowledgement')
    return result.rstrip('\n')


def checkpoint_digest(n, checksum, state):
    return hashlib.sha256(b'OFC1' + n.to_bytes(8, 'big') + checksum + state.encode('ascii')).digest()


def operate(path, limits, lines, output, snapshot=None, checkpoint_every=0, require_existing=False, observe=lambda phase: None):
    # A sibling lock also covers journal bootstrap and the complete replay phase.
    with open(str(path) + '.lock', 'a+b') as lock, contextlib.ExitStack() as stack:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if require_existing and not path.is_file():
            raise ValueError('required journal missing')
        db = stack.enter_context(contextlib.closing(sqlite3.connect(path)))
        if require_existing and db.execute("SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('config','log','tip')").fetchone()[0] != 3:
            raise ValueError('required journal schema missing')
        db.execute('PRAGMA synchronous=FULL')
        db.execute('PRAGMA fullfsync=ON')
        with db:
            db.execute('CREATE TABLE IF NOT EXISTS config (singleton INTEGER PRIMARY KEY CHECK(singleton=1), settings TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY, command TEXT NOT NULL, checksum BLOB NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS tip (singleton INTEGER PRIMARY KEY CHECK(singleton=1), records INTEGER NOT NULL, checksum BLOB NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS checkpoint (singleton INTEGER PRIMARY KEY CHECK(singleton=1), n INTEGER NOT NULL, checksum BLOB NOT NULL, state TEXT NOT NULL, digest BLOB NOT NULL)')
            db.execute('INSERT OR IGNORE INTO tip VALUES (1,0,?)',(GENESIS,))
            db.execute('INSERT OR IGNORE INTO config VALUES (1,?)', (json.dumps([1,*limits]),))
        if json.loads(db.execute('SELECT settings FROM config WHERE singleton=1').fetchone()[0]) != [1,*limits]:
            raise ValueError('journal version or capacity mismatch')
        engine = subprocess.Popen([ROOT/'build/orderflow-stream', *map(str,limits)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        def finish():
            engine.stdin.close()
            engine.wait()
            engine.stdout.close()
        stack.callback(finish)
        checksum = GENESIS
        count = 0
        saved = db.execute('SELECT n,checksum,state,digest FROM checkpoint WHERE singleton=1').fetchone()
        if saved:
            count, checksum, state, expected_digest = saved
            if count < 1 or len(checksum) != 32 or checkpoint_digest(count, checksum, state) != expected_digest:
                raise ValueError('checkpoint integrity mismatch')
            observe('restoring')
            if exchange(engine, 'restore ' + state) != 'restored':
                raise ValueError('checkpoint restore failed')
        for n, command, expected in db.execute('SELECT n, command, checksum FROM log ORDER BY n'):
            count += 1
            frame = exchange(engine, command)
            checksum = digest(checksum, command, frame)
            if n != count or checksum != expected:
                raise ValueError('journal replay mismatch at record ' + str(n))
        if db.execute('SELECT records,checksum FROM tip WHERE singleton=1').fetchone() != (count,checksum):
            raise ValueError('journal tip mismatch')
        for line in lines:
            command = ' '.join(line.split())
            if not command or command.startswith('#'):
                continue
            if command != 'state' and (len(command.split()) != 8 or not all(v.lstrip('-').isascii() and v.lstrip('-').isdigit() for v in command.split())):
                raise ValueError('invalid input command')
            frame = exchange(engine, command)
            if command != 'state':
                checksum = digest(checksum, command, frame)
                count += 1
                with db:
                    db.execute('INSERT INTO log VALUES (?,?,?)', (count, command, checksum))
                    db.execute('UPDATE tip SET records=?,checksum=? WHERE singleton=1',(count,checksum))
            if checkpoint_every and command != 'state' and count % checkpoint_every == 0:
                # The previous prefix remains recoverable until publication and pruning commit together.
                observe('before_checkpoint')
                state = exchange(engine, 'checkpoint')
                observe('state_created')
                with db:
                    db.execute('INSERT OR REPLACE INTO checkpoint VALUES (1,?,?,?,?)',
                               (count, checksum, state, checkpoint_digest(count, checksum, state)))
                    observe('metadata_written')
                    db.execute('DELETE FROM log WHERE n<=?', (count,))
                    observe('prefix_pruned')
                observe('checkpoint_committed')
            print(frame, file=output, flush=True)
        if snapshot:
            # Refuse replacement. Publish only after the complete copy is flushed.
            import tempfile
            temp = tempfile.NamedTemporaryFile(dir=snapshot.parent, delete=False)
            temp.close()
            try:
                with contextlib.closing(sqlite3.connect(temp.name)) as dest:
                    db.backup(dest)
                os.link(temp.name, snapshot)
            finally:
                os.unlink(temp.name)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('journal', type=Path)
    p.add_argument('--limits', nargs=3, type=int, default=[16384,8192,8192], metavar=('LIVE','RECEIPTS','TERMINALS'))
    p.add_argument('--snapshot', type=Path)
    p.add_argument('--checkpoint-every', type=int, default=0, help='atomically checkpoint and prune every N committed records')
    p.add_argument('--require-existing', action='store_true', help='fail closed when a previously initialized journal is missing')
    args = p.parse_args()
    if args.checkpoint_every < 0:
        p.error('checkpoint interval must be nonnegative')
    if not all(1 <= n <= 1000000 for n in args.limits):
        p.error('each capacity must be in [1, 1000000]')
    try:
        operate(args.journal, args.limits, sys.stdin, sys.stdout, args.snapshot, args.checkpoint_every, args.require_existing)
    except (ValueError, OSError, RuntimeError, sqlite3.Error) as exc:
        sys.exit(str(exc))
