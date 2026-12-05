import {createKernel,restoreKernel} from './kernel.mjs'
import {SEEDS,POLICIES,AXES,describe,quoteProperties,costs} from './research-metrics.mjs'
import {DEFAULT_GRAPH,validateGraph} from './research-graph.mjs'

const DEFAULTS={scenario:'The Opening Bell',liquidity:16,latency:2,policy:'TWAP',parentQuantity:40,horizon:420}
export const INTERVENTIONS={
  liquidity:{label:'Thinner provision',settings:{liquidity:4}},
  latency:{label:'Slower messages',settings:{latency:12}},
  shock:{label:'Reference shock',settings:{shock:1800}}
}
const runToEnd=k=>{const v=k.step(10000);if(!v.done)throw Error('Research scheduler budget exhausted');return v}
function top(frame){
  let bid=null,ask=null
  for(const r of frame.book){
    if(r.side===0)bid=Math.max(bid??0,r.price)
    if(r.side===1)ask=Math.min(ask??Infinity,r.price)
  }
  return {bid,ask}
}
function compact(k){
  const v=k.view(),s=k.snapshot().state,p=s.parent
  const cost=costs({quantity:p.quantity,filled:p.filled,notional:p.notional,fees:p.fees,arrivalPrice:p.arrivalPrice,terminalPrice:p.endMark})
  const inside=s.history.filter(h=>Number.isFinite(h.bid)&&Number.isFinite(h.ask))
  const r={seed:s.seed,branchId:s.branchId,events:s.events.length,steps:s.steps,volume:s.volume,rejections:s.rejections,
    spreadTicks:describe(inside.map(h=>(h.ask-h.bid)/100)).mean,observedTwoSided:inside.length,
    quantity:p.quantity,filled:p.filled,notional:p.notional,fees:p.fees,arrivalPrice:p.arrivalPrice,terminalPrice:p.endMark,
    firstFillTime:p.firstFillTime,completionTime:p.completionTime,venueAllocation:p.venueAllocation,vwap:v.metrics.parent.vwap,...cost}
  return {s,r}
}
function trace(s){
  return s.events.filter(e=>e.participantId==='institution'||e.buyerId==='institution'||e.sellerId==='institution').filter(e=>
    ['order-sent','trade','order-expired','order-rejected','order-cancelled','risk-rejected'].includes(e.eventType)).map(e=>
    ({id:e.eventId,type:e.eventType,time:e.simTime,venue:e.venueId,order:e.buyOrderId??e.orderId,qty:e.quantity,price:e.price,fee:e.feeEach??null,reason:e.reason??null}))
}
export async function runResearch(request,engineFactory,progress=()=>{}){
  const {kind}=request
  const seeds=request.checkpointData?[request.checkpointData.state?.seed]:request.seeds??SEEDS
  if(!Array.isArray(seeds)||!seeds.length||seeds.length>8||new Set(seeds).size!==seeds.length||seeds.some(n=>!Number.isSafeInteger(n)||n<0||n>4294967295))throw Error('Use 1–8 distinct 32-bit seeds')
  const rows=[],configs=[],extra={}
  const make=async(raw)=>createKernel({engineFactory,config:{...DEFAULTS,...raw}})
  if(kind==='matrix'){
    const [a,b]=request.axes??['liquidity','latency']
    if(!Object.hasOwn(AXES,a)||!Object.hasOwn(AXES,b)||a===b)throw Error('Choose two different supported experiment axes')
    const grid=request.cell?[request.cell]:AXES[a].values.flatMap(x=>AXES[b].values.map(y=>({[a]:x,[b]:y})))
    if(grid.some(c=>Object.keys(c).length!==2||!AXES[a].values.includes(c[a])||!AXES[b].values.includes(c[b])))throw Error('Unknown matrix coordinates')
    configs.push(...grid)
  }else if(kind==='arena'){
    const quantity=request.quantity??40
    if(![20,40,80].includes(quantity))throw Error('Choose 20, 40 or 80 parent shares')
    const condition=request.liquidity??16
    if(![4,16].includes(condition))throw Error('Unknown arena condition')
    for(const policy of POLICIES)configs.push({policy,parentQuantity:quantity,liquidity:condition})
  }else if(kind==='workbench')configs.push({graph:validateGraph(request.graph??DEFAULT_GRAPH)})
  else if(kind==='realism')configs.push({})
  else if(kind==='parallel'){
    const intervention=request.intervention??'liquidity',settings=INTERVENTIONS[intervention]
    const checkpoint=request.checkpoint??0
    if(!settings||!Object.hasOwn(INTERVENTIONS,intervention)||![0,24,72].includes(checkpoint))throw Error('Invalid checkpoint or branch setting')
    for(const seed of seeds){
      const origin=request.checkpointData?await restoreKernel({engineFactory,snapshot:request.checkpointData}):await make({seed})
      if(request.checkpointData&&origin.view().done)throw Error('Choose an active checkpoint before the terminal state')
      if(!request.checkpointData&&checkpoint)origin.step(checkpoint)
      const before=origin.snapshot()
      const prefix='s'+before.state.steps+'-'+before.state.ancestry.length
      const control=await origin.branch(prefix+'-control',{}),changed=await origin.branch(prefix+'-change',settings.settings)
      for(const [id,k] of [['control',control],['change',changed]]){
        runToEnd(k);const {r,s}=compact(k)
        rows.push({...r,arm:id,checkpoint:before.state.steps,checkpointTime:before.state.time,checkpointDigest:before.digest,originBranch:before.state.branchId,originConfig:before.state.config,...(seed===seeds[0]?{ancestry:s.ancestry}:{}),
          firstEventAfterFork:s.events[before.state.events.length]?.eventId??null})
      }
      if(JSON.stringify(before)!==JSON.stringify(origin.snapshot()))throw Error('Original checkpoint changed')
      progress({done:rows.length,total:seeds.length*2})
    }
    return {kind,seeds,request:{intervention,checkpoint:request.checkpointData?'workspace':checkpoint},settings:settings.settings,baseline:DEFAULTS,rows}
  }else throw Error('Unknown experiment')
  for(const config of configs){
    for(const seed of seeds){
      const k=await make({...config,seed});runToEnd(k)
      const {s,r}=compact(k)
      if(kind==='realism'){
        const engine=await engineFactory('independent-OFX')
        const quotes=s.venues.OFX.commands.map(cmd=>top(engine.submit(cmd)))
        Object.assign(r,{quoteProperties:quoteProperties(quotes),tenUpdateProperties:quoteProperties(quotes,10),sampledCommands:quotes.length})
      }
      if(kind==='arena'){
        const start=s.events.find(e=>e.eventType==='parent-arrival').simTime
        const deadline=s.events.find(e=>e.eventType==='parent-deadline').simTime
        const fills=s.events.filter(e=>e.eventType==='trade'&&e.buyerId==='institution')
        let remaining=r.quantity,prior=start,shareMs=0
        for(const fill of fills){
          if(fill.simTime<prior||fill.simTime>deadline)throw Error('Fill outside mandate interval')
          shareMs+=remaining*(fill.simTime-prior);remaining-=fill.quantity;prior=fill.simTime
        }
        shareMs+=remaining*(deadline-prior)
        Object.assign(r,{unfilledShareMs:shareMs,averageExposedShares:shareMs/(deadline-start),arrivalTime:start,deadline,
          elapsedToCompletion:r.completionTime===null?null:r.completionTime-start,
          filledSlippageBps:r.averagePrice===null?null:10000*(r.averagePrice-r.arrivalPrice)/r.arrivalPrice})
      }
      if(kind==='arena'||kind==='matrix'){
        Object.assign(r,{...config,liquidity:s.config.liquidity,latency:s.config.latency,policy:s.config.policy,
          evidenceEvent:s.events.find(e=>e.eventType==='trade'&&e.buyerId==='institution')?.eventId??null})
        if(kind==='arena'&&seed===seeds[0])r.children=trace(s)
      }
      if(kind==='workbench'){
        const a=s.participants.research
        Object.assign(r,{researchInventory:a.inventory,researchCash:a.cash,researchFees:a.fees,researchExecuted:a.executed,
          decisions:s.events.filter(e=>e.eventType==='agent-decision'&&e.participantId==='research').slice(-24).map(e=>({id:e.eventId,time:e.simTime,observedTime:e.observedTime,action:e.action,graph:e.graph})),researchOrders:a.orders.length,researchFills:a.executions.length})
      }
      rows.push(r);progress({done:rows.length,total:seeds.length*configs.length})
    }
  }
  return {kind,seeds,request:{...request,seeds:undefined},baseline:DEFAULTS,rows,...extra}
}
