"""Audit a single author-supplied FI-2010 day fold. Keep source matrices private."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from time import perf_counter
from studies import PUBLIC, SEED, classification

SUMS = {"Train":"0e8d275fa7217aa11e58a1b4045d1bd070fe0b4a05ed548520ef7c29ce57649f",
        "Test":"5f7535c3b5021722c602de770296ae1ef5e8ce84f1f8bddfafc13807d0de2131"}


def load(folder,part):
    path=folder/f"{part}_Dst_Auction_ZScore_CF_1.txt"
    with path.open("rb") as f:
        h=hashlib.sha256()
        while data:=f.read(1<<20): h.update(data)
    if h.hexdigest()!=SUMS[part]:
        raise ValueError(f"Unexpected {part} matrix hash")
    with path.open() as f:
        rows=[np.fromstring(line,sep=" ") for i,line in enumerate(f) if i<40 or i==144]
    prices_and_sizes=np.stack(rows[:40]).T
    labels=rows[-1]
    if not np.isin(labels,[1,2,3]).all() or not np.isfinite(prices_and_sizes).all(): raise ValueError("Invalid matrix")
    # One lag per feature, independently within each file. The sign is invariant
    # under a fixed feature-wise z-score with positive scale, up to input rounding.
    features=np.sign(np.diff(prices_and_sizes,axis=0)).astype(np.int8)
    # Drop ten events at both file edges as an extra guard around supplied horizons.
    # Infer the direction of raw mid change only when both quote changes have
    # compatible signs. Feature-wise positive scalings cannot change that sign.
    decisions=np.arange(10,len(labels)-11)
    previous_change=features[decisions-1]
    next_change=features[decisions]
    ask,bid=next_change[:,0],next_change[:,2]
    keep=ask*bid>=0
    targets=np.sign(ask+bid).astype(int)+1
    published=(3-labels[decisions]).astype(int)
    same=np.sign(previous_change[:,0]+previous_change[:,2]).astype(int)+1
    audit={"sourceRows":len(labels),"opposingQuotesOmitted":int(sum(~keep)),
           "publishedLabelAgreesWithContemporaneousQuoteSign":float((same==published).mean())}
    return previous_change[keep],targets[keep],audit


def run(folder):
    xt,yt,train_audit=load(folder,"Train")
    xe,ye,test_audit=load(folder,"Test")
    models={"Training prior":None,"Logistic regression":LogisticRegression(max_iter=300),
            "Random forest":RandomForestClassifier(n_estimators=60,min_samples_leaf=25,n_jobs=1,random_state=SEED),
            "Gradient boosting":HistGradientBoostingClassifier(max_iter=40,max_leaf_nodes=8,random_state=SEED)}
    results={}
    for name,model in models.items():
        if model is not None: model.fit(xt,yt)
        start=perf_counter()
        probs=model.predict_proba(xe) if model is not None else np.tile(np.bincount(yt,minlength=3)/len(yt),(len(ye),1))
        latency=(perf_counter()-start)/len(ye)*1e6
        results[name]={**classification(ye,probs),"batchMicrosecondsPerRow":latency}
    evidence={"attribution":"Adamantios Ntakaris, Martin Magris, Juho Kanniainen, Moncef Gabbouj and Alexandros Iosifidis. FI-2010. BigDataFinance, CC BY 4.0.",
              "source":"https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649",
              "fold":"Auction-inclusive z-score CF1","target":"sign of next snapshot mid-price change when independently normalized best bid and ask move in compatible directions","audit":{"train":train_audit,"test":test_audit},
              "nTrain":len(yt),"nTest":len(ye),"sha256":SUMS,"models":results}
    (PUBLIC/"fi-study.json").write_text(json.dumps(evidence,indent=2)+"\n")
    print(evidence["nTrain"],evidence["nTest"],[(name,round(m["macroF1"],4)) for name,m in results.items()])

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    run(parser.parse_args().folder)
