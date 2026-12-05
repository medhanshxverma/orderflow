"""Reproduce four bounded private Nasdaq sessions and emit public coverage counters only."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/'history'))
from v02_study import framed_prefix
from independent_depth import verify_itch

DATES={'01302019':'2019-01-30','08302019':'2019-08-30','10302019':'2019-10-30','12302019':'2019-12-30'}
SYMBOLS=('AAPL','AMZN','GOOG','INTC','MSFT','SPY','AMD','IBM','NVDA','TSLA')
RANGE=8*1024*1024


def run(folder,decoder):
    if folder.resolve().is_relative_to(ROOT):
        raise ValueError('Keep exchange data outside the repository')
    pins=json.loads((HERE/'sources.json').read_text())
    folder.mkdir(exist_ok=True,parents=True)
    out={}
    for code,day in DATES.items():
        obj=pins[day]
        prefix=folder/(code+'.gz.part')
        if not prefix.exists():
            data=subprocess.check_output(['curl','-fsSL','--max-time','120','--range',f'0-{RANGE-1}','--max-filesize',str(RANGE),obj['url']])
            if len(data)!=RANGE or hashlib.sha256(data).hexdigest()!=obj['sha256']:
                raise ValueError('Source changed')
            with prefix.open('xb') as stream:stream.write(data)
        data=prefix.read_bytes()
        if len(data)!=RANGE or hashlib.sha256(data).hexdigest()!=obj['sha256']:
            raise ValueError('Private input differs from pinned source')
        raw,remainder=framed_prefix(data)
        path=folder/(code+'.itch')
        if path.exists():
            if path.read_bytes()!=raw:raise ValueError('Framed input differs')
        else:
            with path.open('xb') as stream:stream.write(raw)
        summary=json.loads(subprocess.check_output([decoder,path,'--strict']))
        cross=verify_itch(path,decoder,SYMBOLS)
        out[day]={'frames':summary['frames'],'openOrders':summary['openOrders'],'unsupported':summary['unsupported'],
                  'typeCounts':summary['counts'],'nativeUnmatchedReferences':0,'framedBytes':len(raw),'trailingBytes':remainder,
                  'framedSHA256':hashlib.sha256(raw).hexdigest(),'independent':cross}
    return out


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('private_folder',type=Path)
    cli.add_argument('decoder',type=Path)
    args=cli.parse_args()
    result=run(args.private_folder,args.decoder.resolve())
    print(json.dumps(result,indent=2,sort_keys=True))
    sys.exit(int(any(x['independent'][k] for x in result.values() for k in ('orderRecordMismatches','depthCellMismatches','unmatchedSelectedReferences'))))
