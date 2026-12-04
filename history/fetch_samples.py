"""Retrieve pinned, bounded validation inputs into a private directory."""
import argparse
import hashlib
import subprocess
import zlib
from pathlib import Path

NASDAQ = "https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH/03272019.NASDAQ_ITCH50.gz"
GOOG = "https://php.lobsterdata.com/info/sample/LOBSTER_SampleFile_GOOG_2012-06-21_10.zip"
RANGE = 8 * 1024 * 1024
SHA = {
    "goog.zip":"2fa66b61c7c4d4cd3f19180aaa7f5937a26355f81b2ac8e4a84e36550e8dde4a",
    "nasdaq.gz.part":"049162938f564c5bcfe7e0d10df0b8162e1d18d660b6047c060fb35712afb779",
    "prefix.itch":"bc7ca0d91751d205331fc51263ed41b3456b0b0aa2e6beb299eee19a9ff345f8"}


def save(folder,name,data):
    if hashlib.sha256(data).hexdigest() != SHA[name]:
        raise ValueError("source checksum changed for "+name)
    dest=folder/name
    if dest.exists():
        if hashlib.sha256(dest.read_bytes()).hexdigest()!=SHA[name]:
            raise ValueError("existing local file differs")
    else:
        with dest.open("xb") as out: out.write(data)


def acquire(folder):
    root=Path(__file__).resolve().parents[1]
    folder=folder.resolve()
    if root == folder or root in folder.parents:
        raise ValueError("choose a private directory outside the source repository")
    folder.mkdir(parents=True,exist_ok=True)
    common=["curl","-fsSL","--max-time","90"]
    lobster=subprocess.check_output([*common,"--max-filesize","4000000",GOOG])
    save(folder,"goog.zip",lobster)
    prefix=subprocess.check_output([*common,"--range","0-"+str(RANGE-1),"--max-filesize",str(RANGE),NASDAQ])
    save(folder,"nasdaq.gz.part",prefix)
    data=zlib.decompressobj(31).decompress(prefix,64*1024*1024)
    end=0
    while end+2<=len(data):
        length=int.from_bytes(data[end:end+2],"big")
        if end+2+length>len(data):break
        if not 11<=length<=1024:raise ValueError("invalid ITCH prefix")
        end+=length+2
    save(folder,"prefix.itch",data[:end])
    print(f"{end:,} complete framed bytes, {len(data)-end} incomplete trailing bytes excluded")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("private_directory",type=Path)
    acquire(parser.parse_args().private_directory)
