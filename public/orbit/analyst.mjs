import {boundedConfig} from './kernel-rules.mjs';
import {validateGraph} from './research-graph.mjs';
import {bsm} from '../quant/pricing.mjs';
export const operations={inspect_market_state:[],inspect_participant:['id'],inspect_order:['id'],inspect_execution:['id'],trace_causal_events:['id'],get_agent_observation:['id'],inspect_venue:['id'],inspect_risk_scenario:['id','shockPct'],calculate_option_greeks:['s','k','t','r','q','v','kind'],validate_experiment_configuration:['config'],run_bounded_simulation:['config','steps'],retrieve_research_reference:['topic'],compare_market_branches:['a','b'],retrieve_benchmark_trace:['rail','workload'],compare_execution_algorithms:['policy']};
const references={
 forecast:['Original FI-2010 forward-label logistic regression matched the training prior after rounding. Both had 74.80% accuracy and 0.2853 macro F1, with no correct up or down predictions.','quant/fi-study.json'],
 forest:['The dated v0.2 forest was evaluated on separate days. Classification scores alone cannot establish net trading profit.','quant/fi-v02.json'],
 latency:['Loopback timings include Python gateways, native IPC and durable SQLite acknowledgments. Simulated message latency has a separate clock.','data/orbit-protocol.json'],
 feed:['The public archive distributes reconstruction summaries. Individual Nasdaq and LOBSTER market records remain off the public site.','data/orbit-research-history.json'],
 realism:['Historical comparisons use a declared sampling interval. Similar percentages across a handful of synthetic transitions cannot establish calibration.','data/orbit-research-fi.json'],
 derivative:['Synthetic volatility nodes follow a specified smile and tenor model. Price and risk estimates depend on the model inputs.','quant/surface.mjs'],
 throughput:['The continuous native matching benchmark measures a resident in-process book and excludes network and durable storage.','data/performance.json'],
 simulation:['The synthetic kernel schedules delayed observations, gateway arrival, risk admission, venue execution and subsequent accounting.','orbit/kernel.mjs'],
 auction:['The simulated auction maximizes executable shares, then resolves ties using imbalance, distance to the reference, and the defined price tie-break.','orbit/kernel-rules.mjs'],
 security:['Public research tools accept bounded synthetic configurations and identifiers from the active session.','orbit/analyst.mjs']
};
const own=(obj,key)=>Object.hasOwn(obj,key);
function shape(obj,fields){if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==fields.length||fields.some(k=>!own(obj,k)))throw Error('Invalid arguments');}
function id(value){if(typeof value!=='string'||!value.length||value.length>64||!/^[a-zA-Z0-9_-]+$/.test(value))throw Error('Invalid identifier');return value;}
function found(value){if(!value)throw Error('No matching evidence in the selected session');return value;}
function subset(obj,keys){return Object.fromEntries(keys.map(k=>[k,obj[k]]));}
function branch(b){shape(b,['id','steps','volume','trades']);id(b.id);for(const k of ['steps','volume','trades'])if(!Number.isSafeInteger(b[k])||b[k]<0||b[k]>1000000)throw Error('Invalid comparison measurement');return b;}
export async function ask(tool,args,env){
 if(typeof tool!=='string'||!own(operations,tool))throw Error('Unsupported research operation');
 shape(args,operations[tool]);const v=env.view;
 const cite=(data,source)=>({data,source});
 if(tool==='retrieve_research_reference'){if(!own(references,id(args.topic)))throw Error('Unknown reference topic');const [answer,source]=references[args.topic];return cite(answer,source);}
 if(tool==='calculate_option_greeks')return cite(bsm(args),'quant/pricing.mjs');
 if(tool==='compare_market_branches'){const a=branch(args.a),b=branch(args.b);return cite({a:a.id,b:b.id,steps:b.steps-a.steps,volume:b.volume-a.volume,trades:b.trades-a.trades},'Explicit supplied branch summaries');}
 if(tool==='retrieve_benchmark_trace'){if(!['FIX','OUCH'].includes(args.rail)||!['resting','crossing','aggressive'].includes(args.workload))throw Error('Unknown benchmark workload');const d=await env.evidence('protocol');return cite(found(d.latency.find(x=>x.rail===args.rail&&x.workload===args.workload)),'data/orbit-protocol.json');}
 if(tool==='compare_execution_algorithms'){if(!['TWAP','VWAP','Immediate','Adaptive','POV'].includes(args.policy))throw Error('Unknown execution policy');const d=await env.evidence('arena'),r=d.rows.filter(x=>x.policy===args.policy);if(!r.length)throw Error('No policy evidence');return cite({seeds:r.length,meanCompletion:r.reduce((n,x)=>n+x.completion,0)/r.length,meanShortfallBps:r.reduce((n,x)=>n+x.shortfallBps,0)/r.length},'data/orbit-research-arena.json');}
 if(tool==='validate_experiment_configuration'||tool==='run_bounded_simulation'){
  const config=boundedConfig(args.config,validateGraph);
  if(tool==='validate_experiment_configuration')return cite(config,'orbit/kernel-rules.mjs');
  if(!Number.isSafeInteger(args.steps)||args.steps<1||args.steps>400)throw Error('Simulation budget is 1–400 steps');
  const result=await env.run(config,args.steps);return cite({seed:config.seed,steps:result.steps,trades:result.metrics.trades,volume:result.metrics.volume,digest:result.digest},'isolated synthetic run / '+config.seed+' / '+result.steps);
 }
 const source=v.sessionId+'/'+v.branchId+'/step-'+v.steps,events=env.events??v.events;
 if(tool==='inspect_market_state')return cite({phase:v.phase,steps:v.steps,simTimeMs:v.time,trades:v.metrics.trades,volume:v.metrics.volume,fees:v.metrics.fees},source);
 const key=id(args.id);
 if(tool==='inspect_order'){const o=found((env.orders??v.orders).find(o=>String(o.id)===key));return cite(subset(o,['id','participantId','venueId','status','quantity','filled','remaining','price','side','arrival']),source+'/order-'+o.id);}
 if(tool==='inspect_execution'||tool==='trace_causal_events'){const e=found(events.find(e=>tool==='inspect_execution'?e.tradeId===key&&e.eventType==='trade':e.eventId===key));return cite(tool==='inspect_execution'?e:{event:e.eventId,parents:e.parentEventIds,children:events.filter(x=>x.parentEventIds.includes(key)).map(x=>x.eventId)},source+'/'+e.eventId);}
 if(tool==='inspect_venue'){const n=found(v.venues.find(n=>n.id===key));return cite(subset(n,['id','bid','ask','feeBps','volume','trades','phase']),source+'/'+key);}
 const p=found(v.participants.find(p=>p.id===key));
 if(tool==='get_agent_observation')return cite(p.observed,source+'/'+(p.observed.eventId??key));
 if(tool==='inspect_risk_scenario'){const shock=args.shockPct;if(!Number.isFinite(shock)||shock< -50||shock>50)throw Error('Choose a simulated price shock from −50% to 50%');return cite({shockPct:shock,shares:p.inventory,mark:v.metrics.mark,cash:p.cash,change:Math.round(p.inventory*v.metrics.mark*shock/100),unit:'USD × 10000'},source+'/'+key);}
 return cite(subset(p,['id','role','cash','inventory','reservedCash','reservedInventory','availableCash','availableInventory','realized','unrealized','fees','executed']),source+'/'+key);
}
