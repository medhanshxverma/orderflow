"""Render the recorded day-level metrics using matplotlib 3.10.5."""
import json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

HERE=Path(__file__).resolve().parent
d=json.loads((HERE.parents[1]/'public/quant/fi-v02.json').read_text())
plt.rcParams.update({'svg.hashsalt':'orderflow-v02','svg.fonttype':'none','font.size':10,'axes.spines.top':False,'axes.spines.right':False})
fig,(ax,bx)=plt.subplots(1,2,figsize=(10,4.3),layout='constrained')
fig.patch.set_facecolor('#F4F1E8')
for axis in (ax,bx):
    axis.set_facecolor('#F4F1E8')
    axis.grid(axis='y',alpha=.2)
days=[9,10,11,14]
labels=['Jun 9','Jun 10','Jun 11','Jun 14'];x=list(range(4))
for label,data,style,color in [
    ('Forest · selected threshold',d['models']['Balanced forest']['decisions']['Selected threshold'],'o-','#28543d'),
    ('Last quote direction',d['baselines']['Last quote direction'],'s--','#985b40'),
    ('Training majority',d['baselines']['Training majority'],'^:','#626871')]:
    ax.plot(x,[z['macroF1'] for z in data['days']],style,label=label,color=color)
ax.set(xticks=x,xticklabels=labels,ylim=(0,.55),ylabel='Macro F1',title='Four previously held-out trading days')
ax.legend(loc='lower left',frameon=False,fontsize=9)
for name,off,col,hatch in [('precision',-.17,'#bd8c68',''),('recall',.17,'#476f59','//')]:
    model=d['models']['Balanced forest']['decisions']['Selected threshold']['pooled']
    bx.bar([0+off,1+off],[model[name][0],model[name][2]],width=.32,color=col,hatch=hatch,label=name.title())
bx.set(xticks=[0,1],xticklabels=['Down','Up'],ylim=(0,.55),ylabel='Fraction',title='Directional decisions still misfire frequently')
bx.legend(frameon=False)
fig.savefig(HERE/'decisions.svg',metadata={'Date':None,'Title':'FI-2010 directional decision study'})
