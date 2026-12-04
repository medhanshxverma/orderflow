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
