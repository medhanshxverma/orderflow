"""Regenerate five standalone data figures. Requires matplotlib 3.10 or compatible."""
from pathlib import Path
import json
from statistics import mean
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

HERE=Path(__file__).resolve().parent
DATA=HERE.parents[1]/'public/data'
def load(key):return json.loads((DATA/f'orbit-research-{key}.json').read_text())
BG='#10131c';FG='#f1f3fa';ICE='#a5c6fc';PEACH='#e7ad86';MUT='#abb5c8'
plt.rcParams.update({'figure.facecolor':BG,'axes.facecolor':BG,'axes.edgecolor':MUT,'text.color':FG,'axes.labelcolor':FG,'xtick.color':MUT,'ytick.color':MUT,'svg.fonttype':'none','svg.hashsalt':'orderflow-v3','font.size':10})
def finish(fig,ax,name,title,subtitle):
    fig.suptitle(title,x=.11,y=.98,ha='left',fontsize=16,fontweight='bold')
    fig.text(.11,.89,subtitle,fontsize=9,color=MUT)
    ax.spines[['top','right']].set_visible(False)
    fig.subplots_adjust(top=.79,bottom=.18,left=.16,right=.94)
    fig.savefig(HERE/(name+'.svg'),metadata={'Date':None});plt.close(fig)
def interval(ax,x,groups,color,label,delta=0):
    vals=[mean(g) for g in groups];lower=[v-min(g) for g,v in zip(groups,vals)];upper=[max(g)-v for g,v in zip(groups,vals)]
    ax.errorbar([v+delta for v in x],vals,yerr=[lower,upper],fmt='o',capsize=4,color=color,label=label)
def main():
    fig,ax=plt.subplots(figsize=(7.4,4));rows=load('matrix')['rows'];ls=[4,16,32];ds=[1,4,12]
    values=[[100*mean(r['completion'] for r in rows if r['liquidity']==l and r['latency']==d) for d in ds] for l in ls]
    ax.imshow(values,cmap=LinearSegmentedColormap.from_list('Orbit',['#26263a','#354d74','#426d92']),aspect='auto',vmin=65,vmax=100)
    for i,line in enumerate(values):
        for j,v in enumerate(line):ax.text(j,i,f'{v:.1f}%',ha='center',va='center',fontsize=13)
    ax.set_xticks(range(3),ds);ax.set_yticks(range(3),ls);ax.set_xlabel('Base message delay (simulated ms)');ax.set_ylabel('Maker size (shares)')
    finish(fig,ax,'liquidity','TWAP parent completion','Synthetic ORB · 40 shares · 8 seeds per cell · 72 runs')
    ps=['Immediate','TWAP','VWAP','POV','Adaptive'];x=list(range(5));fig,ax=plt.subplots(figsize=(7.4,4))
    for data,delta,c,label in [('arena',-.1,ICE,'16-share provision'),('arenaThin',.1,PEACH,'4-share provision')]:
        r=load(data)['rows'];interval(ax,x,[[a['shortfallBps'] for a in r if a['policy']==p] for p in ps],c,label,delta)
    ax.set_xticks(x,ps);ax.set_ylabel('Buy shortfall (bp)');ax.set_ylim(bottom=0);ax.legend(frameon=False,ncol=2,fontsize=8)
    finish(fig,ax,'execution','Execution costs depend on the market condition','Synthetic ORB · mean and observed min–max across 8 seeds · positive costs are worse')
    fig,ax=plt.subplots(figsize=(7.4,4));rs=load('parallel')['rows'];seeds=[r['seed'] for r in rs if r['arm']=='control']
    for i,seed in enumerate(seeds):
        pair=[next(r['filled'] for r in rs if r['seed']==seed and r['arm']==arm) for arm in ('control','change')]
        ax.plot([0,1],pair,color=MUT,alpha=.6,linewidth=1);ax.scatter([0,1],pair,c=[ICE,PEACH],s=20)
    ax.set_xticks([0,1],['Control: 16 shares','Change: 4 shares']);ax.set_xlim(-.15,1.15);ax.set_ylabel('Parent shares filled / 40')
    finish(fig,ax,'parallel','Thinner maker quotes reduced fills in each seed','Synthetic ORB · each connecting line is a pair branching from the same checkpoint')
    fig,ax=plt.subplots(figsize=(7.4,4));fi=load('fi');sim=load('realism')['rows']
    xs=[[100*fi['days'][str(n)]['bothUnchanged']/fi['days'][str(n)]['transitions'] for n in fi['evaluationDays']],
        [100*r['quoteProperties']['bothUnchanged']/r['quoteProperties']['transitions'] for r in sim]]
    for i,values in enumerate(xs):
        for j,y in enumerate(values):ax.scatter(i+(j-(len(values)-1)/2)*.018,y,color=[ICE,PEACH][i],s=26)
        ax.plot([i-.1,i+.1],[mean(values)]*2,color=FG,lw=2)
    ax.set_xticks([0,1],['FI-2010: 4 evaluation days','Orbit: 8 independent seeds']);ax.set_ylabel('Both best quotes unchanged (%)');ax.set_xlim(-.35,1.35);ax.set_ylim(0,105)
    finish(fig,ax,'realism','Similar means conceal different coverage','Licensed FI-2010: 200,269 adjacent snapshots · synthetic OFX: 92 adjacent two-sided quotes')
    fig,ax=plt.subplots(figsize=(7.4,4));d=load('history');dates=list(d);a=[v['frames']/1000 for v in d.values()]
    ax.bar(range(4),a,color=ICE,width=.5)
    for i,n in enumerate(a):ax.text(i,n+10,f'{n:,.1f}k',ha='center')
    ax.set_xticks(range(4),dates);ax.set_ylabel('Complete frames (thousands)');ax.set_ylim(0,800)
    finish(fig,ax,'history','Four additional Nasdaq opening prefixes','Source quality counts · 8 MiB compressed per date · private records excluded')
if __name__=='__main__':main()
