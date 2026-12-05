"""Render four independently usable research figures from the committed evidence."""
from pathlib import Path
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import MaxNLocator
from statistics import mean
HERE=Path(__file__).resolve().parent
r=json.loads((HERE/'journal-evidence.json').read_text())
plt.rcParams.update({'svg.hashsalt':'orderflow-orbit-journal','svg.fonttype':'none','font.size':10,
 'axes.spines.right':False,'axes.spines.top':False,'axes.axisbelow':True,'figure.facecolor':'#eef2f9','axes.facecolor':'#eef2f9',
 'axes.edgecolor':'#535e72','text.color':'#192338','axes.labelcolor':'#192338','xtick.color':'#28354f','ytick.color':'#28354f'})
palette=['#28528b','#ad603b','#64589b'];venues=['OFX','LUX','ARC']
def figure(name,fig):
 fig.savefig(HERE/'figures'/(name+'.svg'),metadata={'Date':None,'Title':name});plt.close(fig)
fig,ax=plt.subplots(figsize=(7.4,3.5),layout='constrained')
base=[0]*22
for venue,col,pattern in zip(venues,palette,['','//','..']):
 vals=r['timeline']['volume'][venue];ax.bar(range(0,440,20),vals,width=17,bottom=base,color=col,label=venue,hatch=pattern)
 base=[a+b for a,b in zip(base,vals)]
ax.set(xlabel='Start of 20 ms interval in simulated time',ylabel='Executed shares',title='An artificial day across three venues');ax.legend(ncols=3,frameon=False);ax.grid(axis='y',alpha=.2)
figure('artificial-economy',fig)
fig,ax=plt.subplots(figsize=(7.4,3.8),layout='constrained')
ts=[e['simTime'] for e in r['trace']];labels=['Venue sample','Consolidator received','Snapshot published','Agent received','Decision','Child sent','Order arrived','Trade booked','Fill delivered']
ys=list(reversed(range(9)))
ax.plot(ts,ys,'-',color='#667691',lw=1.3)
for i,(e,t,y) in enumerate(zip(r['trace'],ts,ys)):
 ax.scatter(t,y,s=45,c=[palette[i%3]],zorder=3);ax.annotate(e['eventId'],(t,y),xytext=(5,3),textcoords='offset points',fontsize=8)
ax.set(yticks=ys,yticklabels=labels,xlabel='Simulated time (ms)',title='Institutional order 21 on LUX');ax.set_xlim(48,81);ax.grid(axis='x',alpha=.2)
figure('market-event',fig)
fig,ax=plt.subplots(figsize=(7.4,3.4),layout='constrained')
rows=r['auction'];xs=range(len(rows))
for off,col,i,label in [(-.17,palette[0],0,'USD 99.99'),(.17,palette[1],1,'USD 100.01')]:
 ax.bar([k+off for k in xs],[v['candidates'][i]['quantity'] for v in rows],width=.33,label=label,color=col,hatch='//' if i else '')
ax.set(xticks=range(3),xticklabels=[v['venueId'] for v in rows],ylim=(0,24),ylabel='Executable shares',title='Both limit candidates clear the same volume at each opening')
ax.legend(frameon=False,ncols=2);ax.grid(axis='y',alpha=.2);ax.yaxis.set_major_locator(MaxNLocator(integer=True));figure('opening-cross',fig)
fig,(ax,bx)=plt.subplots(1,2,figsize=(8.0,3.65),layout='constrained');modes=['price','fee','depth','latency','split']
for i,mode in enumerate(modes):
 rows=[v for v in r['routerTrials'] if v['router']==mode];cost=[v['shortfall']/10000 for v in rows]
 ax.plot([min(cost),max(cost)],[i,i],color=palette[2],lw=2);ax.scatter(mean(cost),i,c=palette[0],zorder=3)
 left=0
 for j,venue in enumerate(venues):
  total=sum(v['allocation'][venue] for v in rows);bx.barh(i,total,left=left,color=palette[j],hatch=['','//','..'][j],label=venue if i==0 else None);left+=total
for a in [ax,bx]:a.set_yticks(range(5),[s.capitalize() for s in modes]);a.invert_yaxis();a.grid(axis='x',alpha=.2)
ax.set(xlabel='USD per 40-share mandate',title='Mean and eight-seed range')
bx.set(xlabel='Completed shares across eight seeds',title='Venue allocation');bx.legend(loc='lower center',bbox_to_anchor=(.5,-.4),ncols=3,frameon=False,fontsize=8)
figure('fragmented-market',fig)
