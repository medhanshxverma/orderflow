"""Archive a specific local Git revision and verify every ZIP member against the Git tree."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import zipfile

def git(*args):
    return subprocess.check_output(["git",*args],cwd=Path(__file__).resolve().parents[1],env={**os.environ,"TZ":"UTC"})

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--revision",required=True)
    parser.add_argument("--version",required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args()
    if not re.fullmatch(r"v\d+\.\d+\.\d+",args.version):
        parser.error("Expected a release version, e.g. v0.3.0")
    revision=git("rev-parse","--verify","--end-of-options",args.revision+"^{commit}").decode().strip()
    timestamp=git("show","-s","--format=%cI",revision).decode().strip()
    args.out.mkdir(parents=True,exist_ok=True)
    checks=[]
    for name,tree,prefix in [("source",revision,"orderflow"),("public",revision+":public","orderflow-public")]:
        target=args.out.resolve()/f"orderflow-{args.version}-{name}.zip"
        git("archive","--format=zip","--mtime="+timestamp,"--prefix="+prefix+"/","--output="+str(target),tree)
        expected={}
        for entry in git("ls-tree","-r","-z",tree).split(b"\0"):
            if entry:
                meta,path=entry.split(b"\t",1)
                expected[prefix+"/"+path.decode()]=meta.split()[2].decode()
        with zipfile.ZipFile(target) as z:
            names=[i.filename for i in z.infolist() if not i.is_dir()]
            if z.testzip() or len(names)!=len(expected) or set(names)!=set(expected):
                raise ValueError("ZIP inventory mismatch")
            for path in names:
                data=z.read(path)
                blob=hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()
                if blob!=expected[path]:
                    raise ValueError("ZIP member mismatch: "+path)
        checks.append(hashlib.sha256(target.read_bytes()).hexdigest()+"  "+target.name)
        print(target.name,len(expected),"files verified")
    (args.out/"SHA256SUMS.txt").write_text("\n".join(checks)+"\n")

if __name__=="__main__":
    main()
