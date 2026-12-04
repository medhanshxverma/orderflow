"""Reproduce native price-index, heap, replay, wire and optional feed measurements."""
import argparse
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import statistics
import subprocess
import tempfile
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
FLAGS = ["-std=c++20", "-O2", "-Wall", "-Wextra", "-pedantic"]
SEEDS = range(71, 76)


def output(args):
    return subprocess.check_output([str(part) for part in args],text=True).strip()


def dump(path, value):
    data=json.dumps(value,indent=2,allow_nan=False)+"\n"
    tmp=path.with_suffix(".tmp"); tmp.write_text(data); tmp.replace(path)


def study(destination, private_itch):
    compiler = os.environ.get("CXX","c++")
    destination.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as folder:
        scratch=Path(folder)
        exe=scratch/"benchmark"; instrumented=scratch/"allocation-trace"; binary=scratch/"tape"
        for path,extra in [(exe,[]),(instrumented,["-DPERF_ALLOC"])]:
            subprocess.run([compiler,*FLAGS,*extra,str(HERE/"benchmark.cpp"),"-o",str(path)],check=True)
        parity=output([exe,"verify"])
        def run(path,index,load,mode,n,shards,seed):
            return json.loads(output([path,index,load,mode,n,shards,seed,binary]))
        configurations=[
            (index,workload,"core",10_000_000,lanes)
            for workload,lanes in [("burst",1),("burst",8),("wide",1),("cancel",1)]
            for index in ("sparse","dense")]
        configurations += [("sparse","burst",mode,100_000,1) for mode in ("core","read-one","read-batch")]
        configurations += [("sparse","burst",mode,2_000,1) for mode in ("core","wire-each","wire-batch")]
        sources=[*sorted((ROOT/"engine").glob("*.hpp")),HERE/"benchmark.cpp",HERE/"dense.hpp",HERE/"run.py",HERE/"wasm.mjs",ROOT/"public/assets/matcher.wasm"]
        result={"schema":1,"platform":platform.system()+" "+platform.release()+" "+platform.machine(),
                "cpu":output(["sysctl","-n","machdep.cpu.brand_string"]) if platform.system()=="Darwin" else platform.processor(),
                "compiler":output([compiler,"--version"]).splitlines()[0],"flags":FLAGS,"python":platform.python_version(),
                "node":output(["node","--version"]),"sha256":{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources},
                "correctness":parity,"runs":[],"allocations":[],"wasm":[],"parser":[]}
        counter_keys=["accepted","events","trades","shares","cancels","outcomeChecksum"]
        reference={}
        for rep,seed in enumerate(SEEDS):
            for tag in (configurations if rep % 2 == 0 else list(reversed(configurations))):
                index,load,mode,count,shards=tag
                row=run(exe,*tag,seed)
                key=(seed,load)
                unit=[row[k]//(count//1000) for k in counter_keys]
                if key in reference and reference[key]!=unit: raise ValueError("outcome mismatch")
                if any(row[k]%(count//1000) for k in counter_keys):raise ValueError("batch fingerprint mismatch")
                reference[key]=unit
                row.pop("newCalls");row.pop("newRequestedBytes")
                result["runs"].append(dict(index=index,workload=load,mode=mode,commands=count,shards=shards,seed=seed,**row))
            # Leave the native fixture current even when the measurement ordering changes.
            run(exe,"sparse","burst","read-batch",1000,1,seed)
            wasm=json.loads(output(["node",HERE/"wasm.mjs",binary,ROOT/"public/assets/matcher.wasm",2]))
            paired=next(r for r in result["runs"] if r["seed"]==seed and r["mode"]=="wire-each")
            if wasm["wireBytes"]!=paired["wireBytes"]:raise ValueError("native and WASM frame sizes differ")
            result["wasm"].append({"seed":seed,"commands":2000,**wasm})
            dump(destination/"measurements.json",result)
            print(f"finished paired seed {seed}",flush=True)
        for index,load,mode,_,shards in configurations:
            label=(index,load,mode,shards)
            if any(tuple(r[k] for k in ("index","workload","mode","shards"))==label for r in result["allocations"]):continue
            count=shards*1000;row=run(instrumented,index,load,mode,count,shards,71)
            if [row[k]//shards for k in counter_keys] != reference[(71,load)]:raise ValueError("instrumented outcome differs")
            result["allocations"].append(dict(index=index,workload=load,mode=mode,shards=shards,commands=count,
                seed=71,newCalls=row["newCalls"],newRequestedBytes=row["newRequestedBytes"],rssPeakBytes=row["rssPeakBytes"]))
        if private_itch is not None:
            path=private_itch.resolve()
            if path.stat().st_size!=21099606 or hashlib.sha256(path.read_bytes()).hexdigest()!="bc7ca0d91751d205331fc51263ed41b3456b0b0aa2e6beb299eee19a9ff345f8":
                raise ValueError("expected pinned bounded Nasdaq prefix; use history/fetch_samples.py")
            itch=scratch/"itch";subprocess.run([compiler,*FLAGS,str(ROOT/"history/itch.cpp"),"-o",str(itch)],check=True)
            source=ROOT/"history/itch.cpp";result["sha256"]["history/itch.cpp"]=hashlib.sha256(source.read_bytes()).hexdigest()
            reference_counts=json.loads(output([itch,path]))
            for i in range(5):
                start=time.perf_counter_ns();counts=json.loads(output([itch,path]));seconds=(time.perf_counter_ns()-start)/1e9
                if counts!=reference_counts or counts["frames"]!=726443:raise ValueError("parser receipt mismatch")
                result["parser"].append({"trial":i,"compressed":False,"bytes":path.stat().st_size,"frames":counts["frames"],"seconds":seconds,
                    "framesPerSecond":counts["frames"]/seconds,"mebibytesPerSecond":path.stat().st_size/(2**20*seconds)})
        dump(destination/"measurements.json",result)
        return result


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",required=True,type=Path,help="output directory for measured trials")
    parser.add_argument("--private-itch",type=Path,help="optional locally authorized history/prefix.itch validation input")
    args=parser.parse_args()
    study(args.output,args.private_itch)
