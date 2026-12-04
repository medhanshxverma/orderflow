"""Run the frozen chronological experiments. Outputs contain held-out predictions and metrics."""
from pathlib import Path
from datetime import date
from time import perf_counter
import hashlib
import json
import numpy as np
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression, LinearRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.preprocessing import StandardScaler
import torch
from torch import nn

PUBLIC = Path(__file__).resolve().parents[1] / "public/quant"
SEED = 1579
torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)


def synthetic(n=4200):
    """Eight book fields (two levels, four fields per level); one-step conditional moves."""
    rng = np.random.default_rng(SEED)
    mid = 10000
    state = 0
    frames, mids = [], []
    for _ in range(n + 1):
        state = .74 * state + rng.normal(0, .50)
        bid, ask = np.maximum(1, np.round(70 * np.exp([state, -state]) + rng.uniform(0, 35, 2)))
        spread = rng.choice([2, 4], p=[.8, .2])
        fields = []
        for level in range(2):
            size = np.array([bid, ask]) if level == 0 else rng.integers(10, 160, 2)
            # Prices relative to the current mid, in integer ticks.
            fields.extend([-spread/2-level, np.log1p(size[0]), spread/2+level, np.log1p(size[1])])
        frames.append(fields)
        mids.append(mid)
        imbalance = (bid-ask)/(bid+ask)
        mid += rng.choice([-1,0,1], p=[.28-.18*imbalance,.44,.28+.18*imbalance])
    x = np.lib.stride_tricks.sliding_window_view(np.array(frames[:-1]), 12, axis=0).transpose(0,2,1)
    ends = np.arange(11, n)
    y = (np.diff(mids)[ends]+1).astype(int)
    return x, y, ends


class SequenceNet(nn.Module):
    def __init__(self, arch):
        super().__init__()
        self.arch = arch
        if arch == "LSTM":
            self.encoder = nn.LSTM(8, 12, batch_first=True)
        elif arch == "Temporal CNN":
            self.encoder = nn.Sequential(nn.Conv1d(8,12,3),nn.ReLU(),nn.Conv1d(12,12,3,dilation=2),nn.ReLU())
        elif arch == "Book CNN + LSTM":
            # Two levels share a projection of each four-field quote before time aggregation.
            self.spatial = nn.Sequential(nn.Linear(4,6), nn.ReLU())
            self.encoder = nn.LSTM(12,12,batch_first=True)
        else:
            self.proj = nn.Linear(8,12)
            self.position = nn.Parameter(torch.zeros(1,12,12))
            self.encoder = nn.TransformerEncoderLayer(12,3,24,dropout=0,batch_first=True)
        self.head = nn.Linear(12,3)

    def forward(self, x):
        if self.arch == "LSTM":
            features = self.encoder(x)[0][:,-1]
        elif self.arch == "Temporal CNN":
            features = self.encoder(x.transpose(1,2))[:,:,-1]
        elif self.arch == "Book CNN + LSTM":
            spatial = self.spatial(x.reshape(*x.shape[:2],2,4)).flatten(2)
            features = self.encoder(spatial)[0][:,-1]
        else:
            features = self.encoder(self.proj(x) + self.position)[:,-1]
        return self.head(features)


def prob_model(name, xt, yt, xe):
    if name == "Training prior":
        return np.tile(np.bincount(yt,minlength=3)/len(yt), (len(xe),1))
    if name in {"Logistic regression","Random forest","Gradient boosting"}:
        model = {"Logistic regression":LogisticRegression(max_iter=300),
                 "Random forest":RandomForestClassifier(n_estimators=60,min_samples_leaf=15,random_state=SEED,n_jobs=1),
                 "Gradient boosting":HistGradientBoostingClassifier(max_iter=40,max_leaf_nodes=8,random_state=SEED)}[name]
        model.fit(xt[:,-1],yt)
        return model.predict_proba(xe[:,-1])
    torch.manual_seed(SEED)
    model = SequenceNet(name)
    optimizer = torch.optim.Adam(model.parameters(),lr=.004)
    train = torch.tensor(xt,dtype=torch.float32)
    target = torch.tensor(yt,dtype=torch.long)
    model.train()
    for _ in range(5):
        for start in range(0,len(xt),96):
            optimizer.zero_grad()
            loss = nn.functional.cross_entropy(model(train[start:start+96]),target[start:start+96])
            loss.backward()
            optimizer.step()
    model.eval()
    with torch.inference_mode():
        return model(torch.tensor(xe,dtype=torch.float32)).softmax(1).numpy()


def classification(y, probs):
    if not (np.isfinite(probs).all() and (probs>=0).all() and np.allclose(probs.sum(1),1,atol=1e-6)):
        raise ValueError("Invalid predicted probabilities")
    pred = probs.argmax(1)
    precision,recall,f1,_ = precision_recall_fscore_support(y,pred,labels=[0,1,2],zero_division=0)
    cal = []
    confidence = probs.max(1)
    for a,b in zip(np.arange(0,1,.1),np.arange(.1,1.1,.1)):
        mask = (confidence>=a)&(confidence<(b if b<.999 else 1.01))
        if mask.any():
            cal.append([int(mask.sum()),float(confidence[mask].mean()),float((pred[mask]==y[mask]).mean())])
    return dict(accuracy=accuracy_score(y,pred),macroF1=f1.mean(),precision=precision.tolist(),recall=recall.tolist(),
                confusion=confusion_matrix(y,pred,labels=[0,1,2]).tolist(),
                brier=float(np.sum((probs-np.eye(3)[y])**2,axis=1).mean()),calibration=cal)


def micro():
    x,y,ends = synthetic()
    methods = ["Training prior","Logistic regression","Random forest","Gradient boosting","LSTM","Temporal CNN","Book CNN + LSTM","Small transformer"]
    scores = []
    for fold,(split,stop) in enumerate([(1800,2600),(2600,3400),(3400,4200)]):
        train = ends+1 < split-11 # purge target and overlapping lookback
        test = (ends>=split)&(ends<stop)
        scaler = StandardScaler().fit(x[train].reshape(-1,8))
        norm = (x-scaler.mean_)/scaler.scale_
        rows = {}
        for method in methods:
            start = perf_counter()
            p = prob_model(method,norm[train],y[train],norm[test])
            metrics = classification(y[test],p)
            metrics["fitAndPredictSeconds"] = round(perf_counter()-start,4)
            metrics["predictionSample"] = [[int(t),int(a),*[round(float(v),5) for v in probs]] for t,a,probs in zip(ends[test][:32],y[test][:32],p[:32])]
            rows[method] = metrics
        scores.append(dict(train=[int(ends[train][0]),int(ends[train][-1])],test=[split,stop-1],n=int(test.sum()),models=rows))
    return scores


def daily_features(rows):
    dates = np.array([date.fromisoformat(d).toordinal() for d,_ in rows])
    rates = np.array([p for _,p in rows])
    ret = np.diff(np.log(rates),prepend=np.nan)*10000
    features, ends, origins = [],[],[]
    weights = .94**np.arange(59,-1,-1)
    for i in range(len(rows)):
        j = np.searchsorted(dates,dates[i]-14,side="right")-1
        if j<60: continue
        window = ret[j-59:j+1]
        ewma = np.sqrt(np.average(window**2,weights=weights))*np.sqrt(252)/100
        features.append([ret[j],np.mean(window[-5:]),np.mean(window[-20:]),np.sqrt(np.mean(window[-5:]**2))*np.sqrt(252)/100,ewma])
        ends.append(i)
        origins.append(j)
    return dates,ret,np.array(features),np.array(ends),np.array(origins)


def daily():
    rows = json.loads((PUBLIC/"fx.json").read_text())
    dates,ret,x,ends,origins=daily_features(rows)
    x,ends,origins=x[:-5],ends[:-5],origins[:-5]
    y=np.array([[ret[i+1],np.sqrt(np.mean(ret[i+1:i+6]**2))*np.sqrt(252)/100] for i in ends])
    folds=[]
    for start,stop in [('2020','2022'),('2022','2023'),('2023','2025')]:
        start_idx = next(i for i,r in enumerate(rows) if r[0]>=start)
        test = np.array([start<=rows[e][0]<stop and rows[e+5][0]<stop for e in ends])
        train = np.array([dates[e+5] <= dates[start_idx]-14 for e in ends])
        models = {}
        for target in (0,1):
            predictions = {"Training mean":np.full(sum(test),np.mean(y[train,target]))}
            if target==0: predictions["Random walk"]=np.zeros(sum(test))
            else:
                predictions["EWMA (.94)"]=x[test,4]
                predictions["Trailing 5-observation RMS"]=x[test,3]
            linear = LinearRegression().fit(x[train],y[train,target])
            predictions["Linear regression"]=linear.predict(x[test])
            boost = HistGradientBoostingRegressor(max_iter=40,max_leaf_nodes=8,random_state=SEED).fit(x[train],y[train,target])
            predictions["Gradient boosting"]=boost.predict(x[test])
            if target==0:
                # ARIMA(1,0,0) conditional least squares on released daily returns.
                last=int(origins[train][-1])
                ar=LinearRegression().fit(ret[1:last,None],ret[2:last+1])
                phi=float(ar.coef_[0])
                mu=float(ar.intercept_)/(1-phi)
                h=ends[test]+1-origins[test]
                predictions["ARIMA(1,0,0) CLS"]=mu+phi**h*(x[test,0]-mu)
            track = {}
            for name,forecast in predictions.items():
                if target==1: forecast=np.maximum(forecast,0)
                actual=y[test,target]
                err=forecast-actual
                counts,edges=np.histogram(err,bins=12)
                track[name]={"errorHistogram":{"counts":counts.tolist(),"edges":edges.tolist()},"MAE":float(np.abs(err).mean()),"RMSE":float(np.sqrt(np.mean(err**2))),
                             "errorQuantiles":np.percentile(err,[5,25,50,75,95]).tolist(),
                             "predictionSample":[[rows[e][0],round(float(a),5),round(float(f),5)] for e,a,f in zip(ends[test][:40],actual[:40],forecast[:40])]}
            models[["return","volatility"][target]]=track
        folds.append(dict(train=[rows[ends[train][0]][0],rows[ends[train][-1]][0]],test=[rows[ends[test][0]][0],rows[ends[test][-1]][0]],n=int(test.sum()),models=models))
    return folds


def run():
    out = dict(version="1.0",seed=SEED,fxSha256=hashlib.sha256((PUBLIC/"fx.json").read_bytes()).hexdigest(),micro=micro(),daily=daily())
    (PUBLIC/"studies.json").write_text(json.dumps(out,allow_nan=False,separators=(",",":"))+"\n")
    print("Recorded three chronological folds for each of three tracks.")


if __name__=="__main__": run()
