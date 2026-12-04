"""Stream a native command tape, restore a versioned checkpoint, or inspect lifecycle events."""
import argparse, hashlib, json, subprocess
from pathlib import Path

def read_tape(path):
    with Path(path).open('rb') as source:
        raw = source.read(1048577)
    if len(raw)>1048576: raise ValueError('Input exceeds 1 MiB')
    if raw.lstrip().startswith(b'{'):
        data=json.loads(raw)
        if data.get('version')!=1 or data.get('instrument')!='OFX': raise ValueError('Unsupported snapshot')
        rows=data['commands']
    else:
        rows=[line.split() for line in raw.decode().splitlines() if line.strip() and not line.lstrip().startswith('#')]
    if len(rows)>4096: raise ValueError('Session exceeds 4096 commands')
    parsed=[]
    for row in rows:
        if not isinstance(row,list) or len(row)!=8:raise ValueError('Expected eight fields')
        c=[int(str(n)) for n in row]
        if any(n<0 or n>2**63-1 for n in (c[0],c[2])):raise ValueError('Invalid ID encoding')
        parsed.append(c)
    return parsed

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source');parser.add_argument('--snapshot');parser.add_argument('--book',action='store_true')
    parser.add_argument('--order');parser.add_argument('--digest',action='store_true')
    args=parser.parse_args();rows=read_tape(args.source)
    # Use temporary storage for input and stream output one frame at a time.
    import tempfile
    with tempfile.TemporaryFile(mode='w+') as stream:
        for c in rows:print(*c,file=stream)
        stream.seek(0)
        proc=subprocess.Popen([str(Path(__file__).resolve().parents[1]/'build/orderflow')],stdin=stream,stdout=subprocess.PIPE,text=True)
        last={'book':[]};digest=hashlib.sha256()
        for line in proc.stdout:
            digest.update(line.encode());last=json.loads(line)
            if args.order:
                for event in last['events']:
                    if args.order in (event['id'],event['other']):print(json.dumps(event))
            elif not any([args.snapshot,args.digest,args.book]):print(line,end='')
        if proc.wait():raise SystemExit('Native decoder rejected input')
    if args.book:print(json.dumps(last['book']))
    if args.digest:print(digest.hexdigest())
    if args.snapshot:
        serialized=[[str(c[0]),c[1],str(c[2]),*c[3:]] for c in rows]
        Path(args.snapshot).write_text(json.dumps(dict(version=1,instrument='OFX',commands=serialized),indent=2)+'\n')
if __name__=='__main__':main()

