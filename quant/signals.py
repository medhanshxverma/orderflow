"""Train delay-specific linear return models and record decision-time predictions."""
import json
from pathlib import Path
import numpy as np
from sklearn.linear_model import LinearRegression
from studies import PUBLIC, daily_features

def make(rows):
    dates,ret,x,ends,origins=daily_features(rows)
    start=next(i for i,row in enumerate(rows) if row[0]>='2023')
    hold=ends>=start
    observed=ends[hold]
    records=[[rows[i][0],rows[o][0],[]] for i,o in zip(observed,origins[hold])]
    models=[]
    for delay in range(1,21):
        # A signal at i schedules execution at i+d. Its target starts at that fix
        # and ends one subsequent fix later. Purge all unavailable training labels.
        eligible=np.where(ends+delay+1<start)[0]
        fit=eligible[dates[ends[eligible]+delay+1]<=dates[start]-14]
        model=LinearRegression().fit(x[fit],ret[ends[fit]+delay+1])
        forecasts=model.predict(x[hold])
        for row,score in zip(records,forecasts):
            row[-1].append(round(float(score),7))
        finished=observed+delay+1<len(rows)
        target=ret[observed[finished]+delay+1]
        err=forecasts[finished]-target
        models.append(dict(delay=delay,trainRows=len(fit),lastTrainDecision=rows[ends[fit][-1]][0],
                           lastTrainTarget=rows[ends[fit][-1]+delay+1][0],testTargets=len(target),
                           rmseBp=float(np.sqrt(np.mean(err**2))),walkRmseBp=float(np.sqrt(np.mean(target**2))),
                           intercept=float(model.intercept_),coefficients=model.coef_.tolist()))
    return {"version":"FX-OLS/post-fill-1","target":"log(P[i+d+1]/P[i+d]) × 10000",
            "features":["last return (bp)","5-fix mean (bp)","20-fix mean (bp)","5-fix annualized RMS (%)","60-fix EWMA RMS (%)"],
            "trainCutoff":rows[start][0],"models":models,"decisions":records}

if __name__=="__main__":
    result=make(json.loads((PUBLIC/"fx.json").read_text()))
    (PUBLIC/"signals.json").write_text(json.dumps(result,separators=(",",":"),allow_nan=False)+"\n")
    print(len(result["decisions"]),"chronological decisions, 20 execution delays")
