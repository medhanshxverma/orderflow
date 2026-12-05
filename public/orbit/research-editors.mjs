import {DEFAULT_GRAPH,NODE_TYPES,validateGraph,makeNode} from './research-graph.mjs'
import {inspectFeed} from './research-feed.mjs'
import {describe} from './research-metrics.mjs'
import {btn,select,number,table,wrap,section,el,details,fmt,download,rangeChart,graphDrawing} from './research-dom.mjs'
const j=x=>JSON.stringify(x,null,2)
export function renderWorkbench(body,{data,runner,notice,evidence,status}){
  let draft=structuredClone(DEFAULT_GRAPH),result=data,selected='n3',nextType='gain',source='n2',target='n3'
  const key='orderflow.orbit.research.graph.1',msg=text=>{status.textContent=text}
  function checked(fn){return ()=>{try{fn()}catch(e){msg(e.message)}}}
  function draw(){
    const nodes=draft.nodes,choices=nodes.map(n=>[n.id,n.id+' · '+NODE_TYPES[n.type].label]),d=nodes.find(n=>n.id===selected)??nodes[0]
    const visual=graphDrawing(draft,NODE_TYPES,id=>{selected=id;draw()})
    const editor=section('Strategy path',visual,details('Typed edge list',table(['Connection','Typed port'],draft.edges.map(([a,b])=>[a+' → '+b,NODE_TYPES[nodes.find(n=>n.id===a)?.type]?.output??'Missing source']))))
    const dType=NODE_TYPES[d?.type]
    if(dType){
      const nodeTools=[select('Node',choices,d.id,v=>{selected=v;draw()})]
      if(dType.param)nodeTools.push(number(dType.param,d.params[dType.param],dType.min,dType.max,['cap','size'].includes(dType.param)?1:.01,
        v=>{d.params[dType.param]=v;msg('Draft updated. Validate or run to check the graph.')}))
      nodeTools.push(btn('Remove node',()=>{if(!nodes.length)return;draft.nodes=nodes.filter(n=>n.id!==d.id);draft.edges=draft.edges.filter(e=>!e.includes(d.id));selected=draft.nodes[0]?.id;draw()}))
      editor.append(wrap('r-tools',...nodeTools))
    }
    const add=checked(()=>{
      if(nodes.length>=12)throw Error('The graph is limited to 12 nodes')
      let n=1;while(nodes.some(x=>x.id==='n'+n))n++
      const nd=makeNode(nextType,'n'+n);nodes.push(nd);selected=nd.id
      if(nextType==='gain'){
        const idx=draft.edges.findIndex(([a,b])=>nodes.find(v=>v.id===b)?.type==='threshold'&&['imbalance','gain'].includes(nodes.find(v=>v.id===a)?.type))
        if(idx>=0){const [a,b]=draft.edges[idx];draft.edges.splice(idx,1,[a,nd.id],[nd.id,b])}
      }
      draw()
    })
    editor.append(wrap('r-tools',select('New node',Object.entries(NODE_TYPES).map(([k,v])=>[k,v.label]),nextType,v=>nextType=v),btn('Add node',add)))
    if(nodes.length){
      if(!nodes.some(n=>n.id===source))source=nodes[0].id
      if(!nodes.some(n=>n.id===target))target=nodes.at(-1).id
      editor.append(wrap('r-tools',select('Source port',choices,source,v=>source=v),select('Destination port',choices,target,v=>target=v),
        btn('Connect',checked(()=>{
          const a=nodes.find(n=>n.id===source),b=nodes.find(n=>n.id===target)
          if(!a||!b||a===b||!NODE_TYPES[a.type].output||NODE_TYPES[a.type].output!==NODE_TYPES[b.type].input)throw Error('Incompatible ports')
          draft.edges=draft.edges.filter(([x,y])=>x!==source&&y!==target);draft.edges.push([source,target]);draw()
        })),btn('Disconnect',()=>{draft.edges=draft.edges.filter(([x,y])=>x!==source||y!==target);draw()})))
    }
    const actions=wrap('r-actions',
      btn('Validate',checked(()=>{draft=validateGraph(draft);draw();msg('Valid typed path · '+draft.nodes.length+' stages.')})),
      btn('Run graph',checked(()=>runner({kind:'workbench',seeds:[19],graph:validateGraph(draft)},r=>{result=r;draw()}))),
      btn('Save graph',checked(()=>{localStorage.setItem(key,j(validateGraph(draft)));msg('Graph saved on this device.')})),
      btn('Restore saved graph',checked(()=>{const raw=localStorage.getItem(key);if(!raw)throw Error('No saved graph on this device');draft=validateGraph(JSON.parse(raw));draw();msg('Saved graph restored.')})),
      btn('Export graph JSON',checked(()=>download('orderflow-strategy.json',j(validateGraph(draft))))),
      btn('Reset draft',()=>{draft=structuredClone(DEFAULT_GRAPH);draw()}))
    const r=result.rows[0],panel=section('Research participant',notice(),el('p','Seed '+r.seed+' · '+r.researchOrders+' orders · '+r.researchFills+' trade receipts.'),
      table(['Ending inventory','Cash ($)','Fees ($)'],[[r.researchInventory,fmt(r.researchCash/10000,4),fmt(r.researchFees/10000,4)]]),
      details('Decision history',table(['Event / ms','Delivered ms','Action','Signal / reason'],r.decisions.map(d=>[d.id+' / '+d.time,d.observedTime,d.action,d.graph?fmt(d.graph.signal,3)+' · '+d.graph.reason:'No two-sided delivered quote']))),
      el('p','Risk caps use delivered inventory at decision time. The exchange independently checks available collateral. Ledger, evaluation and report stages consume exchange results.','r-note'),evidence())
    body.replaceChildren(actions,wrap('r-split',editor,panel))
  }
  draw()
}
const props=[['bothUnchanged','Both unchanged'],['bidUnchanged','Bid unchanged'],['askUnchanged','Ask unchanged'],['coDirectional','Both move together']]
export async function renderObservatory(body,load){
  const [fi,hist,sim]=await Promise.all([load('fi'),load('history'),load('realism')])
  let mode='realism',field='bothUnchanged',group='evaluationDays',stride=1,date=Object.keys(hist)[0],privateReport=null
  function realism(){
    const observed=fi[group].map(n=>fi.days[n]),synthetic=sim.rows.map(r=>stride===10?r.tenUpdateProperties:r.quoteProperties)
    const counts=r=>r.transitions?100*r[field]/r.transitions:null
    const stats=[['FI-2010',observed],['Orbit',synthetic]].map(([label,rs])=>({label,...describe(rs.map(counts))}))
    const denom=xs=>xs.reduce((a,b)=>a+b.transitions,0)
    const f=el('a','Fairdata dataset and license');f.href=fi.sourceUrl
    return wrap('r-split',section('Quote persistence',wrap('r-tools',select('Statistic',props,field,k=>{field=k;draw()}),
      select('Historical days',[['developmentDays','Development · days 1–4'],['evaluationDays','Evaluation · days 7–10']],group,k=>{group=k;draw()}),
      select('Orbit sample cadence',[[1,'Every OFX command'],[10,'Every tenth command']],stride,k=>{stride=+k;draw()})),
      rangeChart(stats,'% of adjacent quotes'),table(['Series','Replicates','Mean %','Minimum %','Maximum %'],stats.map(r=>[r.label,r.n,fmt(r.mean),fmt(r.min),fmt(r.max)]))),
      section('Sampling and provenance',el('p',fmt(denom(observed),0)+' historical and '+fmt(denom(synthetic),0)+' synthetic two-sided transitions. Each dot is the mean of day or seed proportions.'),
        el('p','FI-2010 supplies normalized snapshots for five pooled stocks without per-column symbols or clock times. OrderFlow samples one simulated venue after C++ commands. The event clocks and participant populations differ.','r-note'),
        el('p','FI-2010 · '+fi.creators.join(', ')+'. '+fi.license+'. OrderFlow calculated adjacent-quote statistics.'),f))
  }
  function archives(){
    const r=hist[date],i=r.independent
    return wrap('r-split',section('Historical Nasdaq recordings',select('Session',Object.keys(hist),date,v=>{date=v;draw()}),
      table(['Measure','Coverage'],[['Complete frames',fmt(r.frames,0)],['US Eastern source minute',i.firstFrameMinuteET+'–'+i.lastFrameMinuteET],['Checkpoints',i.checkpoints],['Unmatched native references',r.nativeUnmatchedReferences],['Unsupported types',Object.keys(r.unsupported).length],['Order / depth differences',i.orderRecordMismatches+' / '+i.depthCellMismatches]])),
      section('Independent reference scope',el('p','Two parsers read the same bounded 8 MiB compressed start-of-file sample. They compare orders and summed depth every 8,192 frames and at the end.'),
        table(['Instrument','Display events','Order comparisons'],Object.entries(i.bySymbol).map(([s,v])=>[s,v.displayEvents??0,v.orderRecordsCompared??0])),
        el('p','These counters describe private validation. Full sessions, third-party reference books, hidden orders and queue priority remain outside this comparison.','r-note')))
  }
  function local(){
    const label=el('label','Authorized local recording (.ndjson)'),file=el('input');file.type='file';file.accept='.ndjson,.jsonl,text/plain';label.append(file)
    const report=el('div');if(privateReport)report.append(privateReport)
    file.onchange=async()=>{
      try{
        const f=file.files[0];if(!f)return
        if(f.size>1048576)throw Error('The recording must fit within 1 MiB')
        const x=inspectFeed(await f.text()),view=section('Quality counters',table(['Frames','Snapshots','Updates','Gaps','Duplicates','Clock regressions','Ignored updates'],[[x.frames,x.snapshots,x.updates,x.gaps,x.duplicates,x.clockRegressions,x.ignored]]),
          table(['Instrument','Last sequence','Book state','Age on import'],x.instruments.map(s=>[s.symbol,s.sequence,s.valid?'Coherent':'Waiting for snapshot',fmt(s.ageMs/1000)+' s'+(s.ageMs>10000?' · older than 10 s':' · recent')])))
        privateReport=view;report.replaceChildren(view)
      }catch(error){privateReport=null;report.replaceChildren(el('p',error.message))}
    }
    const example={version:1,mode:'observed',instrument:'EDU',sequence:1,utcMs:1001,type:'snapshot',bids:[[100,4]],asks:[[101,4]]}
    return section('Observed data · local file',el('p','Open a recording you are authorized to inspect. Parsing stays in this tab. The importer reads integer prices and sequence numbers from one venue per instrument. A sequence gap suspends updates until a new snapshot arrives.'),label,report,
      details('File contract and illustrative syntax',el('p','Use one JSON object per line. The example values below are invented. Snapshot arrays are bid-descending and ask-ascending. A level update replaces one quantity; zero removes the level. utcMs is observed UTC epoch milliseconds.'),
        el('pre',j(example)+'\n'+j({version:1,mode:'observed',instrument:'EDU',sequence:2,utcMs:1002,type:'level',side:'bid',price:100,quantity:3}),'r-data')),
      el('p','Source authorization is supplied by the operator. The guest workspace has no authenticated external feed session. Local imports stay out of downloads and notebooks.','r-note'))
  }
  function draw(){body.replaceChildren(wrap('r-tools',select('Environment',[['realism','Historical / synthetic comparison'],['archive','Recorded historical coverage'],['local','Observed authorized file']],mode,k=>{mode=k;draw()})),
    mode==='archive'?archives():mode==='local'?local():realism())}
  draw()
}
