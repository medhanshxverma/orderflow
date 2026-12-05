import {describe,differences,SEEDS,AXES,POLICIES} from './research-metrics.mjs'
import {btn,select,table,wrap,section,el,details,fmt,download,rangeChart,exportChart,exportPng} from './research-dom.mjs'
import {renderWorkbench,renderObservatory} from './research-editors.mjs'
const titles={parallel:['Parallel Universe Lab','Fork a common checkpoint and measure what changes across paired seeds.'],matrix:['Experiment Matrix','Inspect how quote size and message delay change a synthetic market.'],arena:['Execution Arena','Compare five ways to buy the same hypothetical parent order.'],workbench:['Strategy Workbench','Build a typed decision path and inspect its actions in the exchange.'],observatory:['Market Observatory','Compare licensed quote statistics, inspect feed quality and examine the limits of simulated markets.']}
const labels={completion:['Parent completion','%'],spreadTicks:['OFX mean spread','ticks'],shortfallBps:['Implementation shortfall','bp'],volume:['Market volume','shares'],rejections:['Rejections','orders']}
const interventions={liquidity:'Thinner provision',latency:'Slower messages',shock:'Reference shock'}
const scale=(v,field)=>Number.isFinite(v)?v*(field==='completion'?100:1):null
const summaryRows=(items,field)=>items.map(([label,rows])=>({label,...describe(rows.map(r=>scale(r[field],field)))}))
const dataRoot=new URL('../data/',import.meta.url)
const load=async(name)=>{const r=await fetch(new URL('orbit-research-'+name+'.json',dataRoot));if(!r.ok)throw Error('Recorded experiment unavailable');return r.json()}
const json=x=>JSON.stringify(x,null,2)
function addStyles(){
  if(!document.querySelector('link[data-orbit-research]')){
    const l=document.createElement('link');l.rel='stylesheet';l.href=new URL('./research.css',import.meta.url);l.dataset.orbitResearch='true';document.head.append(l)
  }
}
function rangePanel(rows,label,description){
  const chart=rangeChart(rows,labels[label][1])
  const records=rows.map(r=>[r.label,r.n,fmt(r.mean),fmt(r.min),fmt(r.max)])
  const heading=labels[label].join(' · '), exportTitle='OrderFlow synthetic '+heading+'; '+description
  return section(heading,el('p',description,'r-note'),chart,el('p','Dot = mean. Horizontal line = observed seed range.','r-caption'),
    details('Numerical chart data',table(['Condition','Seeds','Mean','Minimum','Maximum'],records)),
    wrap('r-actions',btn('Export SVG',()=>download('orderflow-figure.svg',exportChart(chart,exportTitle),'image/svg+xml')),
      btn('Export PNG',()=>exportPng(chart,exportTitle)),btn('Export CSV',()=>download('orderflow-metrics.csv','condition,seeds,mean,min,max,unit,source\n'+rows.map(r=>[r.label,r.n,r.mean,r.min,r.max,labels[label][1],'synthetic'].join(',')).join('\n'),'text/csv'))))
}

export async function renderResearch(root,route,api={}){
  if(!Object.hasOwn(titles,route))throw Error('Unknown Orbit research route')
  addStyles();root.replaceChildren()
  const page=el('article',null,'or-research'),title=titles[route],body=el('div'),status=el('div','Loading recorded evidence…','r-status')
  status.setAttribute('role','status')
  if(!root.closest('.orbit-center')?.querySelector('h1'))page.append(el('span','Orbit / Research','r-kicker'),el('h1',title[0]),el('p',title[1],'r-intro'))
  page.append(status,body);root.append(page)
  let worker=null,epoch=0,last=null,state='recorded'
  const branchArchive=[]
  const stop=()=>{epoch++;worker?.terminate();worker=null}
  const cleanup=()=>{stop();observer.disconnect()}
  const observer=new MutationObserver(()=>{if(!page.isConnected)cleanup()});observer.observe(document.body,{subtree:true,childList:true})
  const save=async()=>{
    if(!last)return
    if(!api.saveEvidence)return download('orbit-'+route+'.json',json(last))
    try{
      const id=await api.saveEvidence({title:title[0],kind:'experiment',source:'synthetic',configuration:{...last.baseline,...last.request,seeds:last.seeds},
        summary:{runs:last.rows.length,meanCompletion:describe(last.rows.map(r=>r.completion)).mean,meanShortfallBps:describe(last.rows.map(r=>r.shortfallBps)).mean}})
      status.textContent='Saved to the guest notebook'+(id?' · '+id:'')
    }catch(e){status.textContent=e.message}
  }
  const evidence=()=>wrap('r-actions',btn('Export run JSON',()=>download('orbit-'+route+'.json',json(last))),btn(api.saveEvidence?'Save to notebook':'Download evidence',save))
  const notice=()=>el('p',state==='worker'?'Fresh worker result · synthetic three-venue C++/WASM execution.':'Recorded headless result · synthetic three-venue C++/WASM execution.','r-note')
  function runner(request,onDone){
    stop();const run=epoch
    const w=new Worker(new URL('./research-worker.mjs',import.meta.url),{type:'module'});worker=w
    status.replaceChildren(el('span','Running bounded experiment… '),btn('Cancel run',()=>{stop();status.textContent='Run cancelled. The last completed result is still shown.'}))
    w.onmessage=({data})=>{
      if(run!==epoch||!page.isConnected){w.terminate();return}
      if(data.progress){status.firstChild.textContent='Completed '+data.progress.done+' of '+data.progress.total+' runs. ';return}
      stop()
      if(data.error){status.textContent=data.error;return}
      last=data.result;state='worker';if(route==='parallel'){branchArchive.push(last);if(branchArchive.length>12)branchArchive.shift()}status.textContent='Experiment completed.';onDone(last)
    }
    w.onerror=e=>{if(run===epoch){stop();status.textContent='Research worker failed. '+(e.message||'')}}
    w.postMessage(request)
  }
  try{
    if(route==='observatory'){await renderObservatory(body,load);status.textContent='';return cleanup}
    const result=await load(route);if(!page.isConnected)return cleanup
    last=result;if(route==='parallel')branchArchive.push(result);status.textContent=''
    if(route==='workbench'){renderWorkbench(body,{data:result,runner,notice,evidence,status});return cleanup}
    let field=route==='arena'?'shortfallBps':'completion', seedCount=8,liquidity=16,quantity=40,cell={liquidity:16,latency:4},
      axes=['liquidity','latency'],draftAxes=['liquidity','latency'],intervention='liquidity',checkpoint='0',policy='Immediate',sourceRows=result.rows.slice(),matrixRun=null
    const metricsPicker=()=>select('Measure',Object.entries(labels).map(([k,v])=>[k,v[0]]),field,k=>{field=k;draw()})
    function tools(){
      const controls=[metricsPicker()]
      if(route==='parallel')controls.push(select('Intervention',Object.entries(interventions),intervention,v=>{intervention=v}),
        select('Common origin',[['0','Genesis · after auction submissions'],['24','Scheduler step 24'],['72','Scheduler step 72'],...(api.checkpoint?[['workspace','Active workspace checkpoint']]:[])],checkpoint,v=>{checkpoint=v}))
      if(route==='arena')controls.push(select('Provision',[[16,'Normal · 16 shares'],[4,'Thin · 4 shares']],liquidity,v=>{liquidity=+v}),
        select('Parent size',[20,40,80],quantity,v=>{quantity=+v}))
      if(route==='matrix'){
        const choices=Object.entries(AXES).map(([key,val])=>[key,val.label])
        controls.push(select('Rows',choices,draftAxes[0],k=>draftAxes[0]=k),select('Columns',choices,draftAxes[1],k=>draftAxes[1]=k),
          btn('Run full sweep',()=>{
            if(draftAxes[0]===draftAxes[1]){status.textContent='Choose two different axes.';return}
            const chosen=[...draftAxes]
            runner({kind:'matrix',axes:chosen,seeds:SEEDS.slice(0,seedCount)},data=>{
              axes=chosen;sourceRows=data.rows;cell=Object.fromEntries(axes.map(k=>[k,AXES[k].values[0]]));matrixRun=null;draw()
            })
          }))
      }
      controls.push(select('Paired seeds',[1,4,8],seedCount,v=>{seedCount=+v}),
        btn(route==='matrix'?'Rerun selected cell':route==='arena'?'Run five policies':'Run paired branches',async()=>{
          try{
            const request={kind:route,seeds:SEEDS.slice(0,seedCount)}
            if(route==='matrix'){request.cell={...cell};request.axes=[...axes]}
            if(route==='arena')Object.assign(request,{liquidity,quantity})
            if(route==='parallel'){
              Object.assign(request,{intervention,checkpoint:checkpoint==='workspace'?0:+checkpoint})
              if(checkpoint==='workspace')request.checkpointData=await api.checkpoint()
            }
            runner(request,data=>{if(route==='matrix'){matrixRun=data;sourceRows=sourceRows.filter(r=>axes.some(k=>r[k]!==request.cell[k])).concat(data.rows)}draw()})
          }catch(e){status.textContent=e.message}
        }))
      return wrap('r-tools',...controls)
    }
    function matrix(){
      const unit=labels[field][1],[a,b]=axes,row=AXES[a],col=AXES[b]
      const grid=wrap('r-matrix',el('span','Row / col'),...col.values.map(n=>el('span',String(n))))
      for(const l of row.values){
        grid.append(el('span',String(l)))
        for(const delay of col.values){
          const stats=describe(sourceRows.filter(r=>r[a]===l&&r[b]===delay).map(r=>scale(r[field],field)))
          const button=btn(fmt(stats.mean,2),()=>{cell={[a]:l,[b]:delay};draw()})
          button.setAttribute('aria-label',row.label+' '+l+', '+col.label+' '+delay+', '+fmt(stats.mean)+' '+unit)
          button.setAttribute('aria-pressed',String(l===cell[a]&&delay===cell[b]))
          const all=sourceRows.map(r=>scale(r[field],field)).filter(Number.isFinite)
          const u=(stats.mean-Math.min(...all))/(Math.max(...all)-Math.min(...all)||1)
          button.style.background='color-mix(in srgb,var(--r-blue) '+(8+Math.round(25*u))+'%,transparent)'
          grid.append(button)
        }
      }
      const rows=sourceRows.filter(r=>r[a]===cell[a]&&r[b]===cell[b])
      return wrap('r-split',section(labels[field][0]+' · '+unit,el('p','Cell values are seed means. Rows: '+row.label+' ('+row.unit+'). Columns: '+col.label+' ('+col.unit+').','r-note'),grid),
        section('Selected configuration',el('p',row.label+' = '+cell[a]+'. '+col.label+' = '+cell[b]+'.'),
          el('p',matrixRun&&axes.every(k=>matrixRun.request.cell[k]===cell[k])?'Fresh cell rerun.':state==='recorded'?'Recorded sweep.':'Inspect the per-seed rows from this sweep.','r-note'),
          table(['Seed','Value ('+unit+')','First parent trade'],rows.map(r=>[r.seed,fmt(scale(r[field],field)),r.evidenceEvent??'No fill'])),
          details('Configuration and reproduction',el('pre',json({...last.baseline,...cell,seeds:rows.map(r=>r.seed)}),'r-data'),el('code','node orbit/research/reproduce.mjs request.json'))))
    }
    function parallels(){
      const rows=last.rows,control=rows.filter(r=>r.arm==='control'),change=rows.filter(r=>r.arm==='change')
      const ds=differences(control,change,field).map(n=>scale(n,field)),d=describe(ds),sample=change[0],unit=labels[field][1]
      const prior=select('Completed comparison',branchArchive.map((x,i)=>[i,(i+1)+' · '+interventions[x.request.intervention]+' · '+x.rows[0].checkpoint+' steps']),branchArchive.indexOf(last),v=>{last=branchArchive[+v];state=last===result?'recorded':'worker';draw()})
      return wrap('r-split',rangePanel(summaryRows([['Control',control],['Intervention',change]],field),field,'Paired seeds share their pre-branch checkpoint.'),
        section('Branch ancestry',prior,el('p','Origin '+sample.originBranch+' · step '+sample.checkpoint+' · '+sample.checkpointTime+' simulated ms.'),
          wrap('r-flow',el('small',sample.originBranch),el('span','↳'),el('small','control'),el('span','/'),el('small',interventions[last.request.intervention])),
          el('p','Changed '+Object.entries(last.settings).map(([k,v])=>k+' = '+v).join(', ')+'. Earlier scheduled messages retain their timestamps.','r-note'),
          table(['Seed','Control','Intervention','Paired Δ'],control.map((r,i)=>[r.seed,fmt(scale(r[field],field)),fmt(scale(change[i][field],field)),fmt(ds[i])])),
          el('p','Mean paired change '+fmt(d.mean)+' '+unit+' across '+d.n+' seeds. Range '+fmt(d.min)+' to '+fmt(d.max)+'.'),
          details('Checkpoint identity',el('pre',json({digest:sample.checkpointDigest,origin:sample.originConfig,ancestry:sample.ancestry}), 'r-data'))))
    }
    function arena(){
      const rows=last.rows,active=rows.filter(r=>r.policy===policy),trace=active.find(r=>r.children)
      return wrap('r-split',rangePanel(summaryRows(POLICIES.map(p=>[p,rows.filter(r=>r.policy===p)]),field),field,'Buy '+rows[0].quantity+' shares, provision '+rows[0].liquidity+' shares, shared scenario seeds.'),
        section('Parent and child orders',select('Policy',POLICIES,policy,p=>{policy=p;draw()}),
          table(['Seed','Filled / parent','Fees ($)','Shortfall (bp)'],active.map(r=>[r.seed,r.filled+' / '+r.quantity,fmt(r.fees/10000,4),fmt(r.shortfallBps)])),
          details('Arrival, average fill and opportunity cost',table(['Seed','Arrival ($)','Avg fill ($)','Sim VWAP ($)','Residual mark cost ($)','Elapsed to completion (ms)'],active.map(r=>[r.seed,fmt(r.arrivalPrice/10000,4),r.averagePrice==null?'—':fmt(r.averagePrice/10000,4),r.vwap==null?'—':fmt(r.vwap/10000,4),fmt(r.opportunityCost/10000,4),r.elapsedToCompletion??'Incomplete']))),
          details('Exposure and allocation',table(['Seed','Avg exposed shares','Fill slippage (bp)','OFX / LUX / ARC fills'],active.map(r=>[r.seed,fmt(r.averageExposedShares),fmt(r.filledSlippageBps),['OFX','LUX','ARC'].map(v=>r.venueAllocation[v]).join(' / ')]))),
          details('First seed execution trace',table(['Time (ms)','Event','Venue / child','Shares','Price ($)'],(trace?.children??[]).map(c=>[c.time,c.type,(c.venue??'—')+' / '+c.order,c.qty,fmt(c.price/10000,4)]))),
          el('p','Buy shortfall includes paid fees and marks residual shares at the deadline relative to the arrival benchmark. Positive cost is worse. VWAP uses a predefined scheduling profile.','r-note')))
    }
    function draw(){body.replaceChildren(notice(),tools(),route==='matrix'?matrix():route==='arena'?arena():parallels(),evidence())}
    draw()
  }catch(e){status.textContent=e.message}
  return cleanup
}
