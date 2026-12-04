"""Chronological 90% absolute-residual bands for indicative FX; no held-out refitting."""
import json
from pathlib import Path
import sys
import numpy as np
from sklearn.linear_model import LinearRegression
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from studies import PUBLIC,daily_features

def run(rows):
    dates,ret,x,ends,_=daily_features(rows)
    cal_start=next(i for i,r in enumerate(rows) if r[0]>='2021')
    test_start=next(i for i,r in enumerate(rows) if r[0]>='2023')
    result=[]
    for delay in (1,5):
        valid=ends+delay+1<len(rows)
        target_idx=ends[valid]+delay+1; labels=ret[target_idx]; feature=x[valid];origin=ends[valid]
        fit=dates[target_idx]<=dates[cal_start]-14
        cal=(origin>=cal_start)&(dates[target_idx]<=dates[test_start]-14)
        model=LinearRegression().fit(feature[fit],labels[fit])
        prediction=model.predict(feature); error=np.abs(labels-prediction)
        # Finite-calibration upper order statistic on absolute residuals.
        rank=min(cal.sum(),int(np.ceil((int(cal.sum())+1)*.9)))
        half=float(np.sort(error[cal])[rank-1])
        years={}
        for year in ('2023','2024'):
            eligible=np.array([rows[i][0].startswith(year) and rows[j][0].startswith(year) for i,j in zip(origin,target_idx)])
            years[year]={'n':int(eligible.sum()),'covered':int(np.sum(error[eligible]<=half)),
             'coverage':float(np.mean(error[eligible]<=half)),'rmseBp':float(np.sqrt(np.mean(error[eligible]**2)))}
        result.append({'delay':delay,'fitN':int(fit.sum()),'fitLastTarget':rows[target_idx[fit][-1]][0],
                       'calibrationN':int(cal.sum()),'calibrationFirstDecision':rows[origin[cal][0]][0],
                       'calibrationLastTarget':rows[target_idx[cal][-1]][0],'orderStatistic':rank,'halfWidthBp':half,'test':years})
    return result

if __name__=='__main__':
    out=run(json.loads((PUBLIC/'fx.json').read_text()))
    (PUBLIC/'fx-intervals-v02.json').write_text(json.dumps(out,indent=2)+'\n')
    print(out)
