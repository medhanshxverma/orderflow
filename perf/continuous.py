"""Compare the tagged release with the current checkout using the same C++ driver."""
import json
import platform
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
def run(cmd): return subprocess.check_output(cmd,cwd=ROOT,text=True)
with tempfile.TemporaryDirectory() as d:
    temp=Path(d)
    for h in ('types.hpp','book.hpp','pool.hpp'):
        (temp/h).write_text(run(['git','show',f'v0.1.0:engine/{h}']))
    compiler=os.environ.get('CXX','c++')
    for legacy in (True,False):
        run([compiler,'-O2','-std=c++20',*(['-DLEGACY'] if legacy else []),'-I',str(temp if legacy else ROOT/'engine'),'perf/continuous.cpp','-o',str(temp/('legacy' if legacy else 'current'))])
    rows=[]
    for seed in (41,42,43,44,45):
        cases=[('legacy',512,'repeated'),('current',512,'repeated'),('current',512,'continuous'),('current',8192,'continuous')]
        for version,pop,mode in (cases if seed%2 else reversed(cases)):
            record=json.loads(run([str(temp/version),str(pop),str(seed),mode]))
            rows.append(dict(version=version,mode=mode,**record))
    result={'platform':platform.platform(),'compiler':run([compiler,'--version']).splitlines()[0],
            'baseline':run(['git','rev-parse','v0.1.0']).strip(),'trials':rows}
    print(json.dumps(result,indent=2))
