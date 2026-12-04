// Monetary amounts use integer ten-thousandths of a dollar. One share-price tick is 100.
export const REFERENCE=1_000_000;
export const VENUES=['OFX','LUX','ARC'];
export const POLICIES=['Immediate','TWAP','VWAP','POV','Adaptive'];
export const ROUTERS=['price','fee','depth','latency','split'];
export const scenarios={
 'The Opening Bell':{question:'How are submitted limits allocated at one opening price?',parameters:{}},
 'Liquidity Drought':{question:'How does reduced displayed size affect execution?',parameters:{liquidity:4}},
 'The Latency Race':{question:'What changes when messages reach the gateway later?',parameters:{latency:9}},
 'The Large Order':{question:'How much of a parent order completes before its deadline?',parameters:{parentQuantity:100}},
 'Unexpected News':{question:'How do participants respond to a delivered synthetic reference shock?',parameters:{shock:1800}},
 'Market Interruption':{question:'What executes at the reopening auction?',parameters:{interruption:true}},
 'Fragmented Markets':{question:'How does fee-aware routing allocate across venues?',parameters:{router:'fee'}},
 'The Closing Cross':{question:'What quantity clears in the end-of-session auction?',parameters:{}}
};
export const scenarioNames=Object.keys(scenarios);
export function integer(value,low,high,name){
 if(!Number.isSafeInteger(value)||value<low||value>high)throw Error('Invalid '+name);
 return value;
}
export function boundedConfig(input={},validateGraph){
 if(input===null||typeof input!=='object'||Array.isArray(input))throw Error('Invalid configuration');
 const scenario=input.scenario??'The Opening Bell';
 if(!Object.hasOwn(scenarios,scenario))throw Error('Unknown scenario');
 const defaults={seed:1579,scenario,policy:'TWAP',parentQuantity:56,latency:2,decisionLatency:1,liquidity:16,
  feeBps:1,router:'price',shock:0,interruption:false,horizon:420,graph:null,extraNoise:0,band:10000};
 for(const k of Object.keys(input))if(!Object.hasOwn(defaults,k))throw Error('Unknown setting '+k);
 const c={...defaults,...scenarios[scenario].parameters,...input};
 for(const [k,lo,hi] of [['seed',0,4294967295],['parentQuantity',1,300],['latency',1,30],['decisionLatency',1,20],
  ['liquidity',1,60],['feeBps',0,20],['shock',-20000,20000],['horizon',160,850],['extraNoise',0,4],['band',1000,50000]])integer(c[k],lo,hi,k);
 if(!POLICIES.includes(c.policy)||!ROUTERS.includes(c.router)||typeof c.interruption!=='boolean')throw Error('Invalid policy, router or intervention');
 if(c.graph!==null)c.graph=validateGraph(c.graph);
 return c;
}
export function stream(seed,key){
 let x=(seed^2166136261)>>>0;
 for(const ch of key)x=Math.imul(x^ch.charCodeAt(0),16777619)>>>0;
 return x||1;
}
export function draw(state,key){const x=(Math.imul(state[key],1664525)+1013904223)>>>0;state[key]=x;return x/4294967296;}
const before=(a,b)=>a.time<b.time||(a.time===b.time&&a.seq<b.seq);
export function pushTask(s,time,kind,data={}){
 integer(time,s.time,100000,'scheduler time');
 if(s.queue.length>=2048)throw Error('Pending-event limit');
 const t={time,seq:++s.seq,kind,data},q=s.queue;
 let i=q.length;q.push(t);
 while(i){const parent=(i-1)>>1;if(!before(t,q[parent]))break;q[i]=q[parent];i=parent;}
 q[i]=t;
}
export function popTask(q){
 const head=q[0],last=q.pop();
 if(!q.length)return head;
 let i=0;
 while(2*i+1<q.length){
  let child=2*i+1;
  if(child+1<q.length&&before(q[child+1],q[child]))child++;
  if(!before(q[child],last))break;
  q[i]=q[child];i=child;
 }
 q[i]=last;return head;
}
const priority=(a,b)=>a.arrival-b.arrival;
export function clearing(orders,reference){
 integer(reference,1,100000000,'auction reference');
 if(!Array.isArray(orders)||orders.length>2048)throw Error('Auction order limit');
 const ids=new Set();let total=0;
 for(const o of orders){
  if(!o||typeof o.id!=='string'||ids.has(o.id)||typeof o.participantId!=='string'||!o.participantId||!['buy','sell'].includes(o.side))throw Error('Invalid auction identity or side');
  ids.add(o.id);integer(o.price,1,100000000,'auction limit');integer(o.remaining,1,1000000,'auction shares');
  integer(o.arrival,0,Number.MAX_SAFE_INTEGER,'auction priority');total+=o.price*o.remaining;
  if(!Number.isSafeInteger(total))throw Error('Auction notional overflow');
 }
 const levels=[...new Set(orders.map(o=>o.price))].sort((a,b)=>a-b);
 const candidates=levels.map(price=>{
  const total=(side)=>orders.reduce((n,o)=>n+(o.side===side&&(side==='buy'?o.price>=price:o.price<=price)?o.remaining:0),0);
  const demand=total('buy'),supply=total('sell');
  return {price,demand,supply,quantity:Math.min(demand,supply),imbalance:demand-supply};
 });
 const best=[...candidates].sort((a,b)=>b.quantity-a.quantity||Math.abs(a.imbalance)-Math.abs(b.imbalance)||
  Math.abs(a.price-reference)-Math.abs(b.price-reference)||a.price-b.price)[0];
 if(!best?.quantity)return {price:null,quantity:0,imbalance:best?.imbalance??0,candidates,fills:[]};
 const buys=orders.filter(o=>o.side==='buy'&&o.price>=best.price).sort((a,b)=>b.price-a.price||priority(a,b));
 const sells=orders.filter(o=>o.side==='sell'&&o.price<=best.price).sort((a,b)=>a.price-b.price||priority(a,b));
 let i=0,j=0,bi=0,sj=0;
 const fills=[];
 while(i<buys.length&&j<sells.length){
  const b=buys[i],s=sells[j],quantity=Math.min(b.remaining-bi,s.remaining-sj);
  if(b.participantId===s.participantId)throw Error('Crossed self-order in auction');
  fills.push({buy:b.id,sell:s.id,quantity,price:best.price});
  bi+=quantity;sj+=quantity;
  if(bi===b.remaining){i++;bi=0;}if(sj===s.remaining){j++;sj=0;}
 }
 return {...best,candidates,fills};
}
export function selfCross(order,others){
 return others.some(r=>r.participantId===order.participantId&&order.side!==r.side&&
   (order.side==='buy'?r.price<=order.price:r.price>=order.price));
}
export function ranked(venues,side,router){
 const key=side==='buy'?'ask':'bid',size=side==='buy'?'askSize':'bidSize',sign=side==='buy'?1:-1;
 const score=v=>router==='depth'?-v[size]:router==='latency'?v.latency:sign*v[key]+(router==='fee'?Math.ceil(v[key]*v.feeBps/10000):0);
 return Object.values(venues).filter(v=>v[key]!==null&&v.phase==='Continuous').sort((a,b)=>score(a)-score(b)||sign*(a[key]-b[key])||a.id.localeCompare(b.id));
}
export function plannedQuantity(policy,target,progress,filled,outstanding,volume,spread){
 const p=Math.max(0,Math.min(1,progress));
 const profile=[0,.16,.25,.32,.40,.48,.57,.66,.75,.85,1]; // fixed cumulative U-shaped profile
 const t=p*10,idx=Math.min(9,Math.floor(t));
 const share=policy==='Immediate'?1:policy==='VWAP'?profile[idx]+(profile[idx+1]-profile[idx])*(t-idx):p;
 let desired=Math.ceil(target*share);
 if(policy==='POV')desired=Math.min(target,Math.floor(.22*volume));
 if(policy==='Adaptive')desired=Math.ceil(target*Math.min(1,p+(spread<=400?.16:0)));
 return Math.max(0,Math.min(target,desired)-filled-outstanding);
}
export const feeRate=(price,bps)=>Math.ceil(price*bps/10000);
export function fnv(text){
 let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}
 return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
export function canonical(x){
 if(x===null||typeof x!=='object')return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
}
