"""Render the seven journal figures from committed measurements. Requires matplotlib."""
import json
from pathlib import Path
from statistics import median
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import MaxNLocator

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
OUT=HERE/"figures"
OUT.mkdir(exist_ok=True)
READ=lambda p: json.loads((ROOT/p).read_text())
measure=READ("perf/measurements.json")
quant=READ("public/quant/verification.json")
green, brass, ink="#366249","#9a602b","#203c30"
plt.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,"axes.spines.right":False,
                     "axes.labelcolor":ink,"text.color":ink,"axes.edgecolor":ink,"xtick.color":ink,"ytick.color":ink,
                     "figure.facecolor":"#faf9f4","axes.facecolor":"#faf9f4","savefig.facecolor":"#faf9f4"})
def canvas(title):
    fig,ax=plt.subplots(figsize=(7.6,3.7),layout="constrained")
    ax.set_title(title,loc="left",fontsize=15,pad=13)
    return fig,ax
def finish(fig,name):
    fig.savefig(OUT/(name+".png"),dpi=140);plt.close(fig)


def cost():
    fig,ax=canvas("Matching throughput at ten million commands")
    groups=[("burst",1),("burst",8),("wide",1),("cancel",1)]
    for offset,index,color,hatch in [(-.19,"sparse",green,""),(.19,"dense",brass,"//")]:
        values=[[r["commandsPerSecond"]/1e6 for r in measure["runs"] if (r["workload"],r["shards"])==g and
                 r["index"]==index and r["commands"]==10_000_000] for g in groups]
        centers=list(map(median,values))
        ax.bar([i+offset for i in range(4)],centers,width=.36,color=color,label=index.capitalize()+" price index",hatch=hatch)
        ax.errorbar([i+offset for i in range(4)],centers,[[v-min(a) for v,a in zip(centers,values)],
                    [max(a)-v for v,a in zip(centers,values)]],fmt="none",color=ink,capsize=3)
    ax.set_ylabel("Million commands / second")
    ax.set_xticks(range(4),["Burst\n1 symbol","Burst\n8 symbols","Wide prices\n1 symbol","Cancel wave\n1 symbol"])
    ax.legend(frameon=False,loc="upper left");ax.set_ylim(0,20)
    finish(fig,"matching")


def liquidity():
    rows=READ("perf/liquidity.json")["groups"]
    fig,ax=canvas("Depth slippage rises with the requested size")
    for side,fmt,color in [("buy","o-",green),("sell","s--",brass)]:
        subset=[r for r in rows if r["side"]==side]
        ax.plot([r["size"] for r in subset],[r["medianTouchSlippageBp"] for r in subset],
                fmt,color=color,label=side.capitalize(),markersize=5)
    ax.set_xlabel("Requested shares");ax.set_ylabel("Median cost vs best quote (bp)")
    ax.set_ylim(bottom=0);ax.legend(frameon=False)
    finish(fig,"liquidity")


def forecasts():
    data=READ("public/quant/fi-study.json")["models"]["Random forest"]["confusion"]
    fig,ax=canvas("FI-2010 · first-fold directional predictions")
    image=ax.imshow(data,cmap="Greens",vmin=0,vmax=max(map(max,data)))
    for i,row in enumerate(data):
        for j,v in enumerate(row):ax.text(j,i,f"{v:,}",ha="center",va="center",color="white" if v>20000 else ink)
    ax.set_xticks(range(3),["Down","Stationary","Up"]);ax.set_yticks(range(3),["Down","Stationary","Up"])
    ax.set_xlabel("Random forest prediction");ax.set_ylabel("Next observed class")
    finish(fig,"forecast")


def strategy():
    rows=quant["scenarios"];fig,ax=canvas("Commission sensitivity on the same simulated fills")
    for k,fmt,c,label in [("net","o-",green,"After all modeled costs"),("gross","s--",brass,"Before costs")]:
        ax.plot([r["feeBps"] for r in rows],[100*r[k] for r in rows],fmt,color=c,label=label)
    ax.set_xlabel("Commission (bp)");ax.set_ylabel("2023–24 cumulative return (%)");ax.legend(frameon=False)
    finish(fig,"strategy")


def derivatives():
    rows=quant["trees"];fig,ax=canvas("CRR tree error against the analytical European call")
    ax.plot([r["steps"] for r in rows],[abs(r["price"]-quant["reference"]) for r in rows],"o-",color=green)
    ax.set_xscale("log",base=2);ax.set_yscale("log");ax.set_xticks([r["steps"] for r in rows],[str(r["steps"]) for r in rows])
    ax.set_xlabel("Time steps");ax.set_ylabel("Absolute difference (USD per option unit)")
    finish(fig,"pricing")


def recovery():
    data=READ("public/data/institution.json");events=data["events"]
    fig,ax=canvas("Recorded lag at each local failure-lab checkpoint")
    ax.bar([e["step"] for e in events],[e["lag"] for e in events],color=green)
    ax.set_xlabel("Recorded checkpoint (source order)");ax.set_ylabel("Lag reported at checkpoint (commands)")
    ax.set_xticks([e["step"] for e in events]);ax.set_ylim(0,19)
    ax.annotate("Delayed consumer",xy=(2,16),xytext=(3.4,17),arrowprops={"arrowstyle":"->","color":ink})
    ax.text(3.15,2,"Replica caught up at step 3");ax.yaxis.set_major_locator(MaxNLocator(integer=True))
    finish(fig,"recovery")


def runtimes():
    data=READ("public/data/runtimes.json");fig,ax=canvas("Runtime and queue layout on 100,000 shared commands")
    for offset,runtime,color,hatch in [(-.19,"native",green,""),(.19,"wasm-node",brass,"//")]:
        vals=[[r["ms"] for r in data["runs"] if r["runtime"]==runtime and r["mode"]==mode] for mode in (1,2)]
        center=list(map(median,vals));x=[i+offset for i in range(2)]
        ax.bar(x,center,.36,label=runtime,color=color,hatch=hatch)
        ax.errorbar(x,center,[[v-min(a) for v,a in zip(center,vals)],[max(a)-v for v,a in zip(center,vals)]],
                    fmt="none",color=ink,capsize=3)
    ax.set_ylabel("Elapsed milliseconds");ax.set_xticks([0,1],["List queue","Slot-linked queue"]);ax.legend(frameon=False)
    finish(fig,"runtimes")

for plot in (cost,liquidity,forecasts,strategy,derivatives,recovery,runtimes):plot()
