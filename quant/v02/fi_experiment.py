"""Chronological, group-by-day FI-2010 calibration and asymmetric-decision study."""
import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression

HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parents[1]/'public/quant'
DATES=['2010-06-01','2010-06-02','2010-06-03','2010-06-04','2010-06-07','2010-06-08','2010-06-09','2010-06-10','2010-06-11','2010-06-14']
WEIGHTS=[1,1.5,2,3,4,5,6,8]
# Rows are truth D/F/U, columns are the reported classification.
LOSS=np.array([[0,1.5,2],[1,0,1],[2,1.5,0]])
MEMBERS=json.loads((HERE/'fi-members.json').read_text())['members']

@dataclass
class Day:
    x:np.ndarray
    y:np.ndarray
    persistence:np.ndarray
    opposing_x:np.ndarray
    opposing_midpoint_target:np.ndarray
    audit:dict

def signed_features(raw):
    """Causal window: at i, use changes i-7 .. i, all referenced to earlier quotes."""
    changes=np.sign(np.diff(raw,axis=0,prepend=raw[:1])).astype(np.int8)
    prefix=np.vstack([np.zeros((1,raw.shape[1]),dtype=np.int32),np.cumsum(changes,axis=0,dtype=np.int32)])
    decisions=np.arange(10,len(raw)-11)
    trailing=(prefix[decisions+1]-prefix[decisions-7])/8
    x=np.concatenate([changes[decisions],trailing],axis=1).astype(np.float32)
    future=changes[decisions+1]
    keep=future[:,0]*future[:,2]>=0
    y=(np.sign(future[:,0]+future[:,2])+1).astype(np.int8)
    past=(np.sign(changes[decisions,0]+changes[decisions,2])+1).astype(np.int8)
    return decisions,keep,x,y,past

def load_day(folder,number):
    name='Train_Dst_Auction_ZScore_CF_1.txt' if number==1 else f'Test_Dst_Auction_ZScore_CF_{number-1}.txt'
    path=folder/name
    sha=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1<<20),b''):sha.update(block)
    if sha.hexdigest()!=MEMBERS[name]['sha256']:raise ValueError(f'Unverified member {name}')
    with path.open() as f:
        rows=[np.fromstring(line,sep=' ') for k,line in enumerate(f) if k<40 or k in {50,144}]
    raw=np.stack(rows[:40]).T
    middle,source=rows[-2],rows[-1]
    if not np.isfinite(raw).all() or not np.isin(source,[1,2,3]).all():raise ValueError('Malformed source matrix')
    i,keep,x,y,past=signed_features(raw)
    pub=(3-source[i]).astype(np.int8)
    midpoint=np.sign(middle[i+1]-middle[i])+1
    audit={'date':DATES[number-1],'day':number,'member':name,'sha256':sha.hexdigest(),
      'sourceRows':len(raw),'included':int(keep.sum()),'opposedOmitted':int((~keep).sum()),'edgeRowsOmitted':len(raw)-len(i),
      'classCounts':np.bincount(y[keep],minlength=3).tolist(),
      'publishedVsContemporaneous':float((pub[keep]==past[keep]).mean()),
      'publishedVsForward':float((pub[keep]==y[keep]).mean()),
      'midpointRow51AgreesForward':float((midpoint[keep]==y[keep]).mean()),
      'midpointLabelsOnOmitted':np.bincount(midpoint[~keep].astype(int),minlength=3).tolist()}
    return Day(x[keep],y[keep],past[keep],x[~keep],midpoint[~keep].astype(np.int8),audit)

def metrics(truth,pred):
    c=np.bincount(3*truth.astype(int)+pred,minlength=9).reshape(3,3)
    tp=np.diag(c);actual=np.sum(c,axis=1);chosen=np.sum(c,axis=0)
    precision=tp/np.maximum(chosen,1);recall=tp/np.maximum(actual,1)
    f1=2*tp/np.maximum(actual+chosen,1)
    return {'n':len(truth),'accuracy':float(tp.sum()/c.sum()),'macroF1':float(f1.mean()),
        'precision':precision.tolist(),'recall':recall.tolist(),'f1':f1.tolist(),'confusion':c.tolist(),
        'decisionLoss':float(np.sum(c*LOSS)/c.sum())}

def probability_metrics(truth,probs):
    predicted=probs.argmax(1);confidence=probs.max(1)
    if not (np.isfinite(probs).all() and np.allclose(probs.sum(1),1) and (probs>=0).all()):raise ValueError('Bad probabilities')
    bins=[]
    for b in range(10):
        mask=np.minimum(9,(confidence*10).astype(int))==b
        if mask.any():bins.append([int(mask.sum()),float(confidence[mask].mean()),float((predicted[mask]==truth[mask]).mean())])
    return {'brier':float(np.square(probs-np.eye(3)[truth]).sum(1).mean()),
            'nll':float(-np.log(np.clip(probs[np.arange(len(truth)),truth],1e-12,1)).mean()),
            'bins':bins,'ece':float(sum(n*abs(conf-acc) for n,conf,acc in bins)/len(truth))}

def logp(p):return np.log(np.maximum(p,1e-12))
def adjusted(p,k):return (p*np.array([k,1,k])).argmax(1)

def run(folder):
    days=[load_day(folder,n) for n in range(1,11)]
    x=np.concatenate([day.x for day in days[:4]]); y=np.concatenate([day.y for day in days[:4]])
    cal,select=days[4:6]; held=days[6:]; test=np.concatenate([d.y for d in held])
    lengths=np.cumsum([len(d.y) for d in held])[:-1]
    def summary(pred):
        return {'pooled':metrics(test,pred),'days':[metrics(day.y,p) for day,p in zip(held,np.split(pred,lengths))]}
    prior=np.bincount(y,minlength=3)/len(y)
    out={'source':{'dataset':'Benchmark Dataset for Mid-Price Forecasting of Limit Order Book Data',
                   'creators':['Adamantios Ntakaris','Martin Magris','Juho Kanniainen','Moncef Gabbouj','Alexandros Iosifidis'],
                   'publisher':'BigDataFinance','license':'CC BY 4.0',
                   'licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
                   'record':'https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649',
                   'changes':'OrderFlow transformed signed quote changes, generated forward labels and aggregated evaluation metrics.'},
         'protocolSha256':hashlib.sha256((HERE/'PROTOCOL.md').read_bytes()).hexdigest(),
         'days':[d.audit for d in days],'roles':{'fit':[1,2,3,4],'calibrate':[5],'selectThreshold':[6],'evaluate':[7,8,9,10]},
         'thresholdGrid':WEIGHTS,'lossMatrix':LOSS.tolist(),'classOrder':['Down','Flat','Up'],
         'baselines':{'Training majority':summary(np.full(len(test),prior.argmax())),
                      'Last quote direction':summary(np.concatenate([d.persistence for d in held]))},
         'models':{}}
    learners={'Unweighted logistic':LogisticRegression(max_iter=350),
              'Balanced logistic':LogisticRegression(max_iter=350,class_weight='balanced'),
              'Balanced forest':RandomForestClassifier(n_estimators=48,max_depth=9,min_samples_leaf=32,class_weight='balanced',random_state=1579,n_jobs=2)}
    for name,model in learners.items():
        model.fit(x,y)
        calibration=LogisticRegression(max_iter=350).fit(logp(model.predict_proba(cal.x)),cal.y)
        on_select=calibration.predict_proba(logp(model.predict_proba(select.x)))
        scores=[metrics(select.y,adjusted(on_select,k))['macroF1'] for k in WEIGHTS]
        k=WEIGHTS[int(np.argmax(scores))]
        raw=np.concatenate([model.predict_proba(d.x) for d in held])
        mapped=calibration.predict_proba(logp(raw))
        # Secondary sensitivity after a CF1-only field identification. These
        # additional labels are never supplied to training, calibration or selection.
        extra_x=np.concatenate([d.opposing_x for d in held])
        extra_y=np.concatenate([d.opposing_midpoint_target for d in held])
        extra_p=calibration.predict_proba(logp(model.predict_proba(extra_x)))
        inclusive=metrics(np.concatenate([test,extra_y]),adjusted(np.vstack([mapped,extra_p]),k))
        out['models'][name]={'allTransitionsRow51Secondary':inclusive,'thresholdMultiplier':k,'selectionF1':scores,
            'unmapped':probability_metrics(test,raw),'calibrated':probability_metrics(test,mapped),
            'decisions':{'Raw argmax':summary(raw.argmax(1)),'Calibrated argmax':summary(mapped.argmax(1)),
              'Selected threshold':summary(adjusted(mapped,k)),'Expected cost':summary((mapped@LOSS).argmin(1))}}
    return out

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('folder',type=Path)
    result=run(parser.parse_args().folder)
    (PUBLIC/'fi-v02.json').write_text(json.dumps(result,allow_nan=False,separators=(',',':'))+'\n')
    print('Frozen evaluation:',[(d['date'],d['included']) for d in result['days'][6:]])
    print('Threshold macro F1:',[(k,v['decisions']['Selected threshold']['pooled']['macroF1']) for k,v in result['models'].items()])
