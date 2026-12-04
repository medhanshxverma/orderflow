"""Build the public Engine Room worksheet from archived local measurements."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "perf/measurements.json").read_text())
RUNTIME = json.loads((ROOT / "public/data/runtimes.json").read_text())
RAW = DATA["runs"]
SOURCE = "https://github.com/medhanshxverma/orderflow/blob/main/perf/measurements.json"

def native(index,load,mode,n,shards,key):
    runs = sorted((r for r in RAW if (r["index"],r["workload"],r["mode"],r["commands"],r["shards"])
                   == (index,load,mode,n,shards)),key=lambda r:r["seed"])
    assert len(runs)==5 and [r["seed"] for r in runs]==list(range(71,76))
    return [r[key] for r in runs]

def profile(index,load,shards,key):
    result, = [r[key] for r in DATA["allocations"] if (r["index"],r["workload"],r["mode"],r["shards"])
               == (index,load,"core",shards)]
    return [result]

def measure(label, unit, pairs, note, trial="Seed", ids=None):
    return {"label":label,"unit":unit,"series":[[name,[round(x,5) for x in values]] for name,values in pairs],
            "trial":trial,"ids":ids or list(range(71,76)),"note":note}

def case(label,metrics): return {"label":label,"metrics":metrics}
def section(label,note,cases): return {"label":label,"note":note,"cases":cases}

index_names = (("sparse","Sparse price tree"),("dense","Bounded tick array"))
workloads = (("Narrow burst · one symbol","burst",1),("Narrow burst · eight symbols","burst",8),
             ("Wide price spacing · one symbol","wide",1),("Cancellation wave · one symbol","cancel",1))
core_cases=[]; heap_cases=[]
for name,load,shards in workloads:
    def core(key):
        return [(label,native(idx,load,"core",10_000_000,shards,key)) for idx,label in index_names]
    def allocation(key):
        return [(label,profile(idx,load,shards,key)) for idx,label in index_names]
    core_cases.append(case(name,[
        measure("Throughput","cmd/s",core("commandsPerSecond"),"Ten million commands per trial in fresh 1,000-command books. Each eight-symbol group is interleaved on the same thread."),
        measure("Execution rate","fills/s",core("executionsPerSecond"),"Only trade events count as executions. Placement and cancellation in the cancellation wave produce zero trades."),
        *[measure("Group mean, "+percentile,"ns/cmd",core("groupMean"+percentile.upper()+"ns"),
                 "Percentiles describe per-command means across groups of 1,000 commands per active symbol. Individual instruction tail latency is measured in the queue study above.")
          for percentile in ("p50","p95","p99")]]))
    heap_cases.append(case(name,[
        measure("Peak resident memory","MiB",[(lab,[v/2**20 for v in vals]) for lab,vals in core("rssPeakBytes")],
                "Process high-water mark includes startup, one warm-up group and the ten-million-command timed run."),
        measure("Allocation calls","calls/group",allocation("newCalls"),"One separately instrumented seed counts ordinary global C++ new calls for one 1,000-command group per symbol. No timing range is available.",ids=[71]),
        measure("Requested allocation bytes","KiB/group",[(lab,[v/1024 for v in vals]) for lab,vals in allocation("newRequestedBytes")],
                "Total requested bytes, including temporary objects. This excludes direct malloc, custom aligned allocations and allocations outside the measured group.",ids=[71])]))

def sparse_burst(mode,n,key):return native("sparse","burst",mode,n,1,key)
scaling = section("Scaling","Compare the same sparse-index narrow burst across command counts. Fresh 1,000-command sessions bound book size at every scale.",[
    case("Command count · one symbol",[
        measure("Throughput","cmd/s",[(f"{n:,} commands",sparse_burst("core",n,"commandsPerSecond")) for n in (2000,100000,10000000)],
                "Five paired seeds per count. The 2,000-command trial contains only two groups and is especially sensitive to noise.")]),
    case("Active symbols · 10 million commands",[
        measure("Aggregate throughput","cmd/s",[(f"{n} active "+("symbol" if n==1 else "symbols"),
                native("sparse","burst","core",10_000_000,n,"commandsPerSecond")) for n in (1,8)],
                "Each symbol receives the same per-book workload; eight books are processed round-robin on a single thread. This measures working-set and dispatch costs.")])])
replay_modes=(("core","Materialized commands"),("read-one","One record per read"),("read-batch","1,000 records per read"))
wire_modes=(("core","Match and check"),("wire-each","Full book each receipt"),("wire-batch","Full book at checkpoint"))
replay=section("Replay and encoding","Read boundaries and output contracts change the cost paid per command.",[
    case("Replay · 100,000 commands",[
        measure("Throughput","cmd/s",[(lab,sparse_burst(mode,100000,"commandsPerSecond")) for mode,lab in replay_modes],
                "The 40-byte records are read from a warm, buffered file. Each 1,000-command session opens the file and checks its header and length. Matching and outcome checks are included.")]),
    case("JSON output · 2,000 commands",[
        measure("Throughput","cmd/s",[(lab,sparse_burst(mode,2000,"commandsPerSecond")) for mode,lab in wire_modes],
                "Both encoding modes preserve every receipt. One sends full visible depth every time; the other emits one complete checkpoint per session. Transfer and JSON parsing are excluded."),
        measure("Encoded output","KiB/trial",[(lab,[v/1024 for v in sparse_burst(mode,2000,"wireBytes")]) for mode,lab in wire_modes[1:]],
                "Encoded string lengths across each 2,000-command trial. Intermediate receipts in the checkpoint contract have an empty book array.")])])
parser=section("Historical input","The pinned Nasdaq prefix has 726,443 complete ITCH frames and 21,099,606 uncompressed bytes. The replay source is kept private.",[
    case("Nasdaq ITCH · warm file",[
        measure(label,unit,[("Decoder and reconstruction",[r[key] for r in DATA["parser"]])],
                "Elapsed time includes process startup, buffered reads, decoding, tracked-order reconstruction and the summary response. Download and gzip inflation are excluded; 201,906 ancillary frames are counted outside semantic coverage.",
                "Trial",list(range(1,6)))
        for label,unit,key in [("Frame rate","frames/s","framesPerSecond"),("Input bandwidth","MiB/s","mebibytesPerSecond")]])])
runtimes=section("Native and WebAssembly","The WASM measurements were taken in Node on the same host. Browser rendering and network transfer are outside these timing boundaries.",[])
for mode,label in [(1,"List queues"),(2,"Slot-linked queues")]:
    pairs=[(name,[r["ms"] for r in RUNTIME["runs"] if r["runtime"]==runtime and r["mode"]==mode])
           for runtime,name in [("native","Native C++"),("wasm-node","WASM in Node")]]
    runtimes["cases"].append(case(label+" · 100,000 commands",[
        measure("Elapsed time","ms/trial",pairs,"Each run includes the generator, matching and event creation. All five runs in each runtime produced 92,277 fills. Lower elapsed time is faster.",
                "Trial",list(range(1,6)))]))
runtimes["cases"].append(case("Full JSON ABI · 2,000 commands",[
    measure("Throughput","cmd/s",[("Native C++",sparse_burst("wire-each",2000,"commandsPerSecond")),
            ("WASM in Node",[r["commandsPerSecond"] for r in DATA["wasm"]])],
            "One call per command with the production serialized book and receipt. The encoded byte counts agreed in each pair. Native also computes an event checksum.")]))
views=[section("Price index and latency","The tree and bounded 4,096-tick array have slot-linked FIFO queues and identical tested matching outcomes.",core_cases),
       section("Memory and allocations","RSS and instrumented allocation totals measure different properties. Allocation profiling runs separately from timing.",heap_cases),
       scaling,replay,parser,runtimes]
out={"version":1,"host":DATA["cpu"]+" · "+DATA["platform"],"compiler":DATA["compiler"],
     "source":SOURCE,"sections":views}
dest=ROOT/"public/data/performance.json"
dest.write_text(json.dumps(out,separators=(",",":"),ensure_ascii=False,allow_nan=False)+'\n')
print(len(views),"sections,",sum(len(c["metrics"]) for s in views for c in s["cases"]),"selectable measurements,",dest.stat().st_size,"bytes")
