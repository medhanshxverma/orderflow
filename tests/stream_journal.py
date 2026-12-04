import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

with tempfile.TemporaryDirectory() as td:
    db, snap = [Path(td)/s for s in ('journal','snapshot')]
    def run(path, commands, *args, check=True):
        return subprocess.run([sys.executable,'scripts/stream.py',str(path),'--limits','5000','32','16',*args],
                              input=commands,text=True,capture_output=True,check=check)
    commands=''.join(f'{i} 0 {i} 1 100 1 0 0\n' for i in range(1,4201))
    run(db,commands,'--snapshot',str(snap))
    tail='4201 1 4201 0 0 200 2 0\n4202 2 201 0 0 0 0 0\n4203 3 201 1 200 1 0 0\nstate\n'
    a=run(db,tail).stdout
    assert a==run(snap,tail).stdout
    frames=list(map(json.loads,a.splitlines()))
    assert [e['other'] for e in frames[0]['events'] if e['kind']=='trade']==[str(i) for i in range(1,201)]
    assert frames[1]['result']=='ok' and frames[2]['result']=='terminal order'
    assert len(frames[-1]['book'])==3999
    assert json.loads(run(db,tail.splitlines()[0]+'\n').stdout)['events']==[]
    invalid = run(db,'4204 2 202 0 0 0 0 0\ninvalid\n',check=False)
    assert invalid.returncode and len(invalid.stdout.splitlines())==1
    assert len(json.loads(run(db,'state\n').stdout)['book'])==3998
    with sqlite3.connect(db) as conn:
        conn.execute('DELETE FROM log WHERE n=(SELECT MAX(n) FROM log)')
    assert 'tip mismatch' in run(db,'state\n',check=False).stderr
    with sqlite3.connect(snap) as conn:
        conn.execute("UPDATE log SET command='1 4 0 0 0 0 0 0' WHERE n=1")
    assert 'replay mismatch' in run(snap,'state\n',check=False).stderr
    print('4200-order snapshot restored, fills and cancel/amend race reproduced, retry and acknowledged prefix survived restart, altered journal rejected.')

# Contend for the same writer lock with two real processes. A successful first
# receipt is a barrier proving the leader holds the lock before the challenger.
for first_cancel in (False, True):
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory)/'race.db'
        argv = [sys.executable,'scripts/stream.py',str(path)]
        cancel = '2 2 1 0 0 0 0 0' if first_cancel else '3 2 1 0 0 0 0 0'
        amend = '3 3 1 1 200 5 0 0' if first_cancel else '2 3 1 1 200 5 0 0'
        first, second = (cancel,amend) if first_cancel else (amend,cancel)
        owner = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,text=True)
        try:
            owner.stdin.write('1 0 1 1 100 10 0 0\n'+first+'\n');owner.stdin.flush()
            assert json.loads(owner.stdout.readline())['result']=='ok'
            assert json.loads(owner.stdout.readline())['result']=='ok'
            loser = subprocess.run(argv,input=second+'\n',text=True,capture_output=True)
            assert loser.returncode and not loser.stdout
        finally:
            owner.stdin.close();owner.wait(timeout=15);owner.stdout.close()
        after = subprocess.check_output(argv,input=second+'\nstate\n',text=True)
        receipt, view = map(json.loads,after.splitlines())
        assert receipt['result']==('terminal order' if first_cancel else 'ok')
        assert not view['book']
        # Force a real SQLite transaction failure after native matching and
        # confirm that no receipt is emitted before the failed database write.
        with sqlite3.connect(path) as conn:
            conn.execute("CREATE TRIGGER stop_write BEFORE INSERT ON log BEGIN SELECT RAISE(ABORT,'injected write refusal'); END")
        denied = subprocess.run(argv,input='4 0 4 1 100 8 0 0\n',text=True,capture_output=True)
        assert denied.returncode and not denied.stdout and 'injected write refusal' in denied.stderr
        with sqlite3.connect(path) as conn:conn.execute('DROP TRIGGER stop_write')
        result = subprocess.check_output(argv,input='state\n4 0 4 1 100 8 0 0\n',text=True)
        prior,fresh=map(json.loads,result.splitlines())
        assert not prior['book'] and fresh['events'][0]['kind']=='accepted'
print('Concurrent cancel/amend contenders fenced in both orders. Database write refusal produced no acknowledgment or committed effect.')
