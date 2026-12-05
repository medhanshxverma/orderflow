"""Compute four scale-invariant quote-persistence statistics on official normalized FI-2010 members."""
import argparse
from collections import Counter
import hashlib
import json
from itertools import islice
from pathlib import Path

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
PINS=json.loads((ROOT/'history/v02_sources.json').read_text())['fi2010']['members']


def properties(bid,ask):
    if len(bid)!=len(ask) or len(bid)<2:raise ValueError('unaligned prices')
    counts=Counter({'transitions':len(bid)-1,'bidUnchanged':0,'askUnchanged':0,'bothUnchanged':0,'coDirectional':0})
    for i in range(1,len(bid)):
        b=bid[i]-bid[i-1];a=ask[i]-ask[i-1]
        counts['bidUnchanged']+=b==0
        counts['askUnchanged']+=a==0
        counts['bothUnchanged']+=b==a==0
        counts['coDirectional']+=a*b>0
    return dict(counts)


def run(folder):
    days={}
    for n in (1,2,3,4,7,8,9,10):
        name='Train_Dst_Auction_ZScore_CF_1.txt' if n==1 else f'Test_Dst_Auction_ZScore_CF_{n-1}.txt'
        path=folder/name;digest=hashlib.sha256()
        with path.open('rb') as f:
            for block in iter(lambda:f.read(1048576),b''):digest.update(block)
        if digest.hexdigest()!=PINS[name]['sha256']:raise ValueError('Unverified FI input')
        with path.open() as f: ask,_,bid=list(islice(f,3))
        days[n]=properties(list(map(float,bid.split())),list(map(float,ask.split())))
    return {'source':'FI-2010 Auction/ZScore','creators':['Adamantios Ntakaris','Martin Magris','Juho Kanniainen','Moncef Gabbouj','Alexandros Iosifidis'],
            'license':'CC BY 4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
            'sourceUrl':'https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649',
            'changes':'Adjacent top-of-book direction and persistence counts computed by OrderFlow. No raw observations included.',
            'developmentDays':[1,2,3,4],'evaluationDays':[7,8,9,10],'days':days}


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('private_fi_folder',type=Path)
    print(json.dumps(run(cli.parse_args().private_fi_folder),indent=2))
