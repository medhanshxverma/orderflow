import {ask,operations} from './analyst.mjs';
import {open,execute,context} from './session.mjs';
import {safe} from './scene.mjs';
const sources={protocol:'orbit-protocol.json',arena:'orbit-research-arena.json'};
const data=new Map();
function evidence(key){if(!Object.hasOwn(sources,key))throw Error('Unknown evidence');if(!data.has(key))data.set(key,fetch(new URL('../data/'+sources[key],import.meta.url)).then(r=>r.json()));return data.get(key);}
function defaults(tool,v){
 const p=context.participant||'maker-1',last=v.events.filter(e=>e.eventType==='trade').at(-1),config={seed:v.seed,scenario:v.config.scenario};
 return ({inspect_market_state:{},inspect_participant:{id:p},inspect_venue:{id:context.venue},get_agent_observation:{id:p},inspect_order:{id:context.order||v.orders.at(-1)?.id||'1'},inspect_execution:{id:last?.tradeId??'t1'},trace_causal_events:{id:context.event||last?.eventId||v.events.at(-1).eventId},inspect_risk_scenario:{id:p,shockPct:-5},calculate_option_greeks:{s:100,k:100,t:1,r:.05,q:0,v:.2,kind:'call'},validate_experiment_configuration:{config},run_bounded_simulation:{config,steps:80},retrieve_research_reference:{topic:'forecast'},retrieve_benchmark_trace:{rail:'FIX',workload:'resting'},compare_execution_algorithms:{policy:'TWAP'},compare_market_branches:{a:{id:v.branchId,steps:v.steps,volume:v.metrics.volume,trades:v.metrics.trades},b:{id:v.branchId,steps:v.steps,volume:v.metrics.volume,trades:v.metrics.trades}}})[tool];
}
export async function analystControls(root){
 const box=document.createElement('section');box.innerHTML='<h3>Orbit research tools</h3><p>Deterministic tools inspect the session or run an isolated synthetic experiment. Local model citation selection is available in the private installation.</p><label>Tool<select id="orbit-tool">'+Object.keys(operations).map(t=>'<option value="'+t+'">'+t.replaceAll('_',' ')+'</option>').join('')+'</select></label><label>Arguments (JSON)<textarea id="orbit-args" rows="3">{}</textarea></label><button id="orbit-ask">Run research tool</button><pre role="status" id="tool-answer"></pre>';root.prepend(box);
 const field=box.querySelector('#orbit-args'),tool=box.querySelector('#orbit-tool'),out=box.querySelector('#tool-answer'),run=box.querySelector('#orbit-ask');
 tool.onchange=async()=>{try{field.value=JSON.stringify(defaults(tool.value,await open()));}catch(e){out.textContent=e.message;}};
 run.onclick=async()=>{run.disabled=true;try{if(field.value.length>4096)throw Error('Arguments exceed 4096 characters');const args=JSON.parse(field.value),v=await open(),ledger=await execute('ledger'),result=await ask(tool.value,args,{view:v,...ledger,evidence,run:(config,steps)=>execute('experiment',{config,steps})});out.textContent=typeof result.data==='string'?result.data:JSON.stringify(result.data,null,2);out.textContent+='\nEvidence · '+result.source;}catch(e){out.textContent=e.message;}finally{run.disabled=false;}};
}
