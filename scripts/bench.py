"""Warm up each paired configuration. The same seeded batch is repeated in fresh books."""
import json, platform, statistics, subprocess
from pathlib import Path
def cmd(*args):
    return subprocess.check_output(args, text=True).strip()
runs = []
for workload in ('deep', 'aggressive', 'cancel', 'amend', 'sparse', 'mixed'):
    for count in (10000, 100000, 1000000):
        for engine in ('list', 'pool'):
            cmd('build/bench', engine, workload, '10000', '0')
        for repetition in range(5):
            for engine in (('list','pool') if repetition%2==0 else ('pool','list')):
                raw = cmd('build/bench', engine, workload, str(count), str(41+repetition))
                runs.append(dict(engine=engine,workload=workload,count=count,seed=41+repetition,**json.loads(raw)))
result = dict(host=platform.system()+' '+platform.release()+' '+platform.machine(), cpu=cmd('sysctl','-n','machdep.cpu.brand_string') if platform.system()=='Darwin' else platform.processor(), compiler=cmd('c++','--version').splitlines()[0], commit=cmd('git','rev-parse','HEAD'), flags='-std=c++20 -O2 -Wall -Wextra', runs=runs)
Path('public/data/benchmark.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print(len(runs),'measured trials')

