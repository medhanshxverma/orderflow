// Fixed read-only evidence adapters. No external requests, credentials, order-submission or workspace APIs.
import {bsm} from './quant/pricing.mjs';
const files={bench:'data/benchmark.json',forecast:'quant/fi-study.json',backtest:'quant/verification.json',network:'data/institution.json'};
const cache=new Map();
async function data(key){
    if(!Object.hasOwn(files,key))throw Error('Unknown evidence source');
    if(!cache.has(key))cache.set(key,fetch(new URL(files[key],import.meta.url)).then(r=>{if(!r.ok)throw Error('Evidence unavailable');return r.json();}).catch(e=>{cache.delete(key);throw e}));
    return cache.get(key);
}
export const topics={benchmark:'Which queue had lower tail latency?',forecast:'Did the classifier beat its baseline?',cost:'What did trading costs change?',price:'What does option delta measure?',risk:'How does a volatility shock change the price?',recovery:'What survived the crash?'};
export async function explain(key,args={}){
    if(!Object.hasOwn(topics,key))throw Error('Unknown research question');
    if(key==='benchmark'){
        const config=['deep','aggressive','cancel','amend','sparse','mixed'].includes(args.workload)?args.workload:'cancel';
        const d=await data('bench'),r=d.runs.filter(v=>v.workload===config&&v.count===1e6);
        const median=e=>r.filter(x=>x.engine===e).map(x=>x.p95ns).sort((a,b)=>a-b)[2];
        return {text:'On the '+config+' workload, median within-trial p95 was '+median('list')+' ns for list nodes and '+median('pool')+' ns for intrusive links. Each engine ran five seeds on '+d.cpu+'. Timestamp granularity limits the comparison.',source:'1M commands · seeds 41–45',url:files.bench};
    }
    if(key==='forecast'){
        const d=await data('forecast'),model=Object.hasOwn(d.models,args.model)?args.model:'Logistic regression',m=d.models[model];
        return {text:model+' had macro F1 '+m.macroF1.toFixed(4)+' versus '+d.models['Training prior'].macroF1.toFixed(4)+' for the prior. Its up/down recall was '+m.recall[0].toFixed(2)+' / '+m.recall[2].toFixed(2)+' over '+d.nTest.toLocaleString()+' eligible next-snapshot targets. Class imbalance explains why accuracy alone can look encouraging.',source:'FI-2010 · auction-inclusive CF1',url:files.forecast};
    }
    if(key==='cost'){
        const d=await data('backtest'),s=d.scenarios,low=s[0],high=s.at(-1);
        return {text:'In the recorded cost sweep, '+low.feeBps+' bps produced '+(100*low.net).toFixed(2)+'% net return. At '+high.feeBps+' bps it was '+(100*high.net).toFixed(2)+'%. These are separate runs through the cash-constrained ledger.',source:'Pricing and ledger verification · scenarios',url:files.backtest};
    }
    if(key==='recovery'){
        const d=await data('network');return {text:d.metrics.acknowledged_outcomes_checked+' acknowledged outcomes were checked after recovery. '+d.metrics.acknowledged_outcomes_lost+' were lost and '+d.metrics.duplicate_logical_outcomes+' were duplicated in this single-host experiment.',source:d.id,url:files.network};
    }
    const o=args.contract??{s:100,k:100,t:1,r:.05,q:0,v:.2,kind:'call'},base=bsm(o);
    const assumptions=' S='+o.s+', K='+o.k+', T='+o.t.toFixed(3)+' years, σ='+(100*o.v).toFixed(1)+'%, r='+(100*o.r).toFixed(1)+'%, yield='+(100*o.q).toFixed(1)+'%.';
    if(key==='price')return {text:'The model gives '+base.price.toFixed(4)+' USD per unit. '+(base.delta===null?'The boundary case has an unspecified derivative.':'Delta '+base.delta.toFixed(4)+' is the local price change per dollar move in spot, holding other inputs fixed.')+assumptions,source:'European '+o.kind+' · Black–Scholes–Merton',url:'quant/pricing.mjs'};
    const repriced=bsm({...o,v:o.v+.05});return {text:'Increasing volatility by five percentage points changes the theoretical unit price from '+base.price.toFixed(4)+' to '+repriced.price.toFixed(4)+' USD.'+assumptions,source:'Fully repriced European '+o.kind,url:'quant/pricing.mjs'};
}

