"""Price-return research on Yale's historical equity index; no realized fill inference."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import subprocess
import numpy as np

REPO=Path(__file__).resolve().parents[2]
SOURCE='https://williamgoetzmann.com/new-york-stock-exchange/data/nyse_indexes.csv'
EXPECTED='ba1a42917acae339f54631d6fcf64967d8ecb089510304e45ea96fed9bf09554'

def run(path):
    if REPO in path.resolve().parents:raise ValueError('Use private input outside the repository')
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run(['curl','-fsSL','--max-time','30','--max-filesize','2000000','-o',str(path),SOURCE],check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=EXPECTED:raise ValueError('Publisher vintage changed; review before rerunning')
    with path.open() as f: data=list(csv.DictReader(f))
    rows=[]
    for i in range(2,len(data)-1):
        past,now,future=data[i-1:i+2]
        if now['ID2020']<'1870' or not all(r['r2021'] and int(r['n_quoted'])>0 for r in (past,now,future)): continue
        # Day-of-month values label the month, without proving an exact issue/publication time.
        # Leave the decision month between the last permitted past return and the target.
        rows.append((now['ID2020'],future['ID2020'],100*float(past['r2021']),100*float(future['r2021'])))
    train=[r for r in rows if r[1]<'1890']
    calibration=[r for r in rows if '1890'<=r[0] and r[1]<'1900']
    mean=float(np.mean([r[3] for r in train]))
    configs={'Zero price change':lambda row:0,'Training mean':lambda row:mean,'Lagged persistence':lambda row:row[2]}
    results={}
    for name,fn in configs.items():
        errs=sorted(abs(row[3]-fn(row)) for row in calibration)
        half=errs[min(len(errs),int(np.ceil(.9*(len(errs)+1))))-1]
        periods=[]
        for start,end in [('1900','1914'),('1915','1926')]:
            subset=[r for r in rows if r[0]>=start and r[1]<end]
            error=np.array([r[3]-fn(r) for r in subset])
            periods.append({'firstDecisionMonth':subset[0][0][:7],'lastTargetMonth':subset[-1][1][:7],
                'n':len(subset),'maePctPoints':float(np.mean(abs(error))),'rmsePctPoints':float(np.sqrt(np.mean(error**2))),
                'intervalHalfWidthPctPoints':half,'covered':int(np.sum(abs(error)<=half)),
                'coverage':float(np.mean(abs(error)<=half))})
        results[name]=periods
    return {'source':SOURCE,'sha256':EXPECTED,'attribution':'Data made available through the International Center for Finance at Yale University; Goetzmann, Ibbotson and Peng, Old NYSE historical database, 2021 revised vintage.',
        'target':'Next monthly price-only index return, percentage points','trainingN':len(train),'calibrationN':len(calibration),
        'periods':results,'scope':'Descriptive index returns, unknown trade prices, no fills/dividends. 1914 excluded. Previously observed macro eras; no contemporary vintage reconstruction.'}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('private_csv',type=Path)
    r=run(p.parse_args().private_csv)
    (REPO/'public/quant/equity-v02.json').write_text(json.dumps(r,indent=2)+'\n')
    print(r['trainingN'],r['calibrationN'],r['periods']['Zero price change'])
