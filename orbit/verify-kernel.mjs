import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {createKernel,restoreKernel,scenarioNames,POLICIES,ROUTERS} from '../public/orbit/kernel.mjs';
import {pushTask,popTask,clearing,selfCross,canonical,fnv,stream,draw,ranked,plannedQuantity} from '../public/orbit/kernel-rules.mjs';
import {engineFactory,logicalSha} from './headless.mjs';
const groups=[];
async function check(name,fn){await fn();groups.push(name);}
const make=(config={})=>createKernel({engineFactory,config});
const whole=async config=>{const k=await make(config);k.step(10000);return k;};
function until(k,pred){let v=k.view();for(let n=0;n<10000&&!pred(v)&&!v.done;n++)v=k.step();assert.ok(pred(v));return v;}
function verifyTrades(s){
 const holdings=Object.fromEntries(Object.keys(s.participants).map(id=>[id,{cash:1e9,inventory:140,executed:0,fees:0,ids:[]}]));
 let fees=0,volume=0;const ids=new Set(),parents=new Set();
 for(const e of s.events){
  assert.equal(e.schemaVersion,1);assert.ok(!parents.has(e.eventId));
  assert.ok(e.parentEventIds.every(id=>parents.has(id)));parents.add(e.eventId);
  if(e.eventType!=='trade')continue;
  assert.ok(!ids.has(e.tradeId));ids.add(e.tradeId);
  assert.notEqual(e.buyerId,e.sellerId);
  const b=holdings[e.buyerId],a=holdings[e.sellerId],n=e.price*e.quantity;
  b.cash-=n+e.feeEach;a.cash+=n-e.feeEach;
  b.inventory+=e.quantity;a.inventory-=e.quantity;
  for(const p of [a,b]){p.fees+=e.feeEach;p.executed+=e.quantity;p.ids.push(e.tradeId);}
  fees+=2*e.feeEach;volume+=e.quantity;
 }
 assert.equal(s.fees,fees);assert.equal(s.volume,volume);assert.equal(s.tradeSeq,ids.size);
 for(const [id,account] of Object.entries(holdings)){
  const p=s.participants[id];
  for(const k of ['cash','inventory','executed','fees'])assert.equal(p[k],account[k]);
  assert.deepEqual(p.executions,account.ids);
  assert.equal(p.knownInventory,p.inventory);
  assert.equal(p.reservedCash+p.reservedInventory,0);
  assert.ok(p.cash>=0&&p.inventory>=0);
 }
 for(const o of Object.values(s.orders)){assert.equal(o.filled+o.remaining,o.quantity);assert.equal(o.reserved,0);}
}
await check('Heap and independent stream invariants',()=>{
 const s={time:0,seq:0,queue:[]},r={random:stream(17,'external')},expected=[];
 for(let i=0;i<500;i++){const time=Math.floor(draw(r,'random')*20);pushTask(s,time,'x');expected.push([time,i+1]);}
 expected.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const archive=[];while(s.queue.length){const t=popTask(s.queue);archive.push([t.time,t.seq]);}assert.deepEqual(archive,expected);
 s.time=5;assert.throws(()=>pushTask(s,4,'x'));assert.throws(()=>pushTask(s,Number.MAX_SAFE_INTEGER+1,'x'));
 assert.equal(stream(1,'noise'),stream(1,'noise'));assert.notEqual(stream(1,'noise'),stream(1,'exogenous'));
});
await check('Auction oracle, priority, residual and reference ties',()=>{
 const row=(id,side,price,remaining,arrival=Number(id))=>({id,side,price,remaining,arrival,participantId:id});
 assert.equal(clearing([row('1','buy',100,2)],100).quantity,0);
 assert.throws(()=>clearing([row('1','other',100,2)],100));
 assert.throws(()=>clearing([row('1','buy',100,-1)],100));
 assert.throws(()=>clearing([row('1','buy',100,2),row('1','sell',100,3)],100));
 assert.throws(()=>clearing(Array.from({length:100},(_,i)=>row(String(i),'buy',100000000,1000000)),100),/overflow/);
 const o=[row('1','buy',110,8),row('2','buy',110,5),row('3','sell',90,10)];
 const c=clearing(o,100);assert.equal(c.price,90);assert.equal(c.quantity,10);assert.equal(c.imbalance,3);
 assert.deepEqual(c.fills.map(v=>[v.buy,v.sell,v.quantity]),[['1','3',8],['2','3',2]]);
 assert.equal(clearing(o,105).price,110);
 const rng={r:1579};
 for(let trial=0;trial<200;trial++){
  const os=Array.from({length:9},(_,i)=>row(String(i+1),i%2?'buy':'sell',900+100*Math.floor(draw(rng,'r')*5),1+Math.floor(draw(rng,'r')*8)));
  const cross=clearing(os,1100);let best=null;
  for(const price of new Set(os.map(o=>o.price))){
   const demand=os.filter(o=>o.side==='buy'&&o.price>=price).reduce((n,o)=>n+o.remaining,0);
   const supply=os.filter(o=>o.side==='sell'&&o.price<=price).reduce((n,o)=>n+o.remaining,0);
   const rank=[-Math.min(demand,supply),Math.abs(supply-demand),Math.abs(price-1100),price];
   const better=!best||rank.find((x,i)=>x!==best[i])!==undefined&&(()=>{const i=rank.findIndex((x,i)=>x!==best[i]);return rank[i]<best[i];})();
   if(better)best=rank;
  }
  assert.equal(cross.quantity,-best[0]);if(cross.quantity)assert.equal(cross.price,best[3]);
  assert.equal(cross.quantity,cross.fills.reduce((n,f)=>n+f.quantity,0));
 }
});
await check('Preflight self-cross including hidden reserve and sweeping FOK',()=>{
 const order={participantId:'p',side:'buy',price:110},others=[{participantId:'x',side:'sell',price:100},{participantId:'p',side:'sell',price:110,shown:1,remaining:12}];
 assert.equal(selfCross(order,others),true);assert.equal(selfCross({...order,price:100},others),false);
 assert.equal(selfCross({...order,participantId:'z'},others),false);
});
let baseline;
await check('Scenario days, reservation release, independent accounting and causal links',async()=>{
 for(const scenario of scenarioNames){
  const k=await whole({scenario}),s=k.snapshot().state;verifyTrades(s);k.audit();
  assert.equal(s.phase,'Closed');assert.ok(s.done);
  assert.ok(s.events.some(e=>e.eventType==='trade'&&e.origin==='cpp-continuous'));
  assert.ok(s.events.some(e=>e.eventType==='trade'&&e.origin==='uniform-price-auction'));
  assert.ok(s.events.every((e,i,a)=>!i||a[i-1].simTime<=e.simTime));
  for(const e of s.events.filter(e=>e.eventType==='agent-decision'))assert.ok(e.observedTime<=e.simTime);
  for(const e of s.events.filter(e=>e.eventType==='venue-quote-delivered'))assert.equal(e.delay,s.venues[e.venueId].dataLatency);
  for(const h of s.history){assert.equal(h.depth,h.bidDepth+h.askDepth);assert.equal(h.depth,h.levels.reduce((n,r)=>n+r[3],0));}
  if(scenario==='Market Interruption')assert.ok(s.phaseHistory.some(r=>r.phase==='Reopening auction'));
  if(scenario==='The Opening Bell')baseline=k;
 }
});
await check('No information before delivery, and agent count independent exogenous inputs',async()=>{
 const k=await make({latency:20}),a=k.view().participants.find(a=>a.id==='momentum');
 assert.equal(a.observed.eventId,null);until(k,v=>v.time>=20);
 assert.equal(k.view().participants.find(a=>a.id==='momentum').observed.eventId,null);
 const large=await whole({extraNoise:3});const x=baseline.snapshot().state,y=large.snapshot().state;
 assert.deepEqual(x.exogenous.map(r=>[r.time,r.price]),y.exogenous.map(r=>[r.time,r.price]));
 assert.equal(Object.keys(y.participants).length,Object.keys(x.participants).length+3);
});
await check('Manual FOK and self-cross atomicity; iceberg replace and cancel; cross-venue reservations',async()=>{
 const k=await make({seed:42});
 until(k,v=>v.time>=32);
 k.manual({side:'sell',quantity:22,price:1000700,peak:2,venueId:'OFX'});let o=k.view().orders.at(-1);
 until(k,v=>v.orders.find(x=>x.id===o.id)?.status==='Working');
 const original=k.snapshot().state.orders[o.id],before=original.remaining;
 k.manual({side:'buy',quantity:30,price:1000700,tif:'FOK',venueId:'OFX'});let incoming=k.view().orders.at(-1);
 until(k,v=>v.orders.find(x=>x.id===incoming.id)?.status==='Rejected');assert.equal(k.snapshot().state.orders[incoming.id].filled,0);
 assert.equal(k.snapshot().state.orders[o.id].remaining,before);
 k.manual({orderType:'replace',side:'sell',quantity:12,price:1000800,venueId:'OFX',orderId:o.id});until(k,v=>v.orders.find(x=>x.id===o.id)?.price===1000800);
 k.manual({side:'sell',quantity:125,price:1000900,venueId:'ARC'});const other=k.view().orders.at(-1);
 assert.ok(k.view().participants.find(a=>a.id==='human').reservedInventory>=125);
 k.manual({side:'sell',quantity:8,price:1000900,venueId:'LUX'});assert.equal(k.view().orders.at(-1).status,'Rejected');
 k.manual({orderType:'cancel',venueId:'OFX',orderId:o.id});until(k,v=>v.orders.find(x=>x.id===o.id)?.status==='Cancelled');
 k.manual({orderType:'cancel',venueId:'ARC',orderId:other.id});until(k,v=>v.orders.find(x=>x.id===other.id)?.status==='Cancelled');
 assert.equal(k.view().participants.find(a=>a.id==='human').reservedInventory,0);
 k.step(10000);verifyTrades(k.snapshot().state);k.audit();
});
await check('Iceberg ownership and all 19 refresh links on a 40-share real fill sequence',async()=>{
 const k=await make({seed:42});until(k,v=>v.time>=35);
 k.manual({venueId:'OFX',side:'sell',price:1000000,quantity:40,peak:2});
 const id=k.view().orders.at(-1).id;k.step(10000);const s=k.snapshot().state;
 assert.equal(s.orders[id].filled,40);
 const refresh=s.events.filter(e=>e.eventType==='engine-refresh');
 assert.equal(refresh.length,19);
 assert.ok(refresh.every(e=>e.orderId===id&&e.participantId==='human'&&e.quantity===2));
 assert.equal(s.events.filter(e=>e.eventType==='trade'&&e.sellOrderId===id).reduce((n,e)=>n+e.quantity,0),40);
 verifyTrades(s);
});
await check('Parent execution bounds, multiple routing policies and common random paths',async()=>{
 const ex=baseline.snapshot().state.exogenous.map(r=>[r.time,r.price]);
 for(const policy of POLICIES)for(const router of ROUTERS){
  const k=await whole({policy,router}),s=k.snapshot().state,v=k.view(),p=v.metrics.parent;
  assert.equal(p.filled+p.residual,p.quantity);assert.ok(p.residual>=0);
  assert.equal(Object.values(p.venueAllocation).reduce((n,q)=>n+q,0),p.filled);
  assert.equal(p.shortfall,p.notional-p.filled*p.arrivalPrice+p.fees+p.opportunityCost);
  assert.deepEqual(s.exogenous.map(r=>[r.time,r.price]),ex);verifyTrades(s);
 }
 const venues={A:{id:'A',phase:'Continuous',bid:999,ask:1000,askSize:4,latency:5,feeBps:25},B:{id:'B',phase:'Continuous',bid:999,ask:1001,askSize:12,latency:2,feeBps:0}};
 assert.equal(ranked(venues,'buy','price')[0].id,'A');assert.equal(ranked(venues,'buy','fee')[0].id,'B');
 assert.equal(plannedQuantity('POV',50,.9,3,1,20,200),0);
});
await check('Checkpoints, branch isolation, batching, mutation detection and manual replay',async()=>{
 const k=await make({seed:71});k.step(90);k.manual({side:'buy',quantity:2,price:998000});
 const before=k.snapshot(),r=await restoreKernel({engineFactory,snapshot:before});
 for(let i=0;i<10;i++)r.step(13);
 k.step(130);assert.equal(r.snapshot().digest,k.snapshot().digest);
 const base=k.snapshot(),fork=await k.branch('thinner',{liquidity:3,latency:4});fork.step(200);
 assert.equal(k.snapshot().digest,base.digest);assert.equal(fork.view().branchId,'thinner');
 const re=await restoreKernel({engineFactory,snapshot:fork.snapshot()});
 assert.deepEqual(re.snapshot(),fork.snapshot());fork.step(10000);re.step(10000);assert.equal(fork.snapshot().digest,re.snapshot().digest);
 const tampered=structuredClone(before);tampered.state.reference+=100;
 await assert.rejects(restoreKernel({engineFactory,snapshot:tampered}),/digest/);
 tampered.digest=fnv(canonical(tampered.state));await assert.rejects(restoreKernel({engineFactory,snapshot:tampered}),/divergence/);
 assert.throws(()=>k.manual({quantity:-3,price:1000000}));assert.equal(k.snapshot().digest,base.digest);
 await assert.rejects(k.branch('bad',{initialCash:3}));
});
await check('Injected mid-batch host failure recovers the last successful boundary',async()=>{
 let fail=false;
 const injected=async()=>{const real=await engineFactory();return {submit(command){if(fail){fail=false;throw Error('Injected venue failure');}return real.submit(command);}};};
 const k=await createKernel({engineFactory:injected});k.step(80);
 const before=k.snapshot();fail=true;assert.throws(()=>k.step(200),/Injected/);assert.equal(k.failed,true);
 assert.throws(()=>k.step(),/Recover/);assert.throws(()=>k.snapshot(),/Recover/);
 const recovered=await k.recover();assert.deepEqual(recovered.snapshot(),before);
 const expected=await restoreKernel({engineFactory,snapshot:before});expected.step(400);
 recovered.step(400);assert.equal(recovered.snapshot().digest,expected.snapshot().digest);
});
const native=process.env.ORDERFLOW_NATIVE??fileURLToPath(new URL('../build/orderflow',import.meta.url));
let parity={status:'not run',commands:0};
if(existsSync(native))await check('Native/WASM frame parity and two independent native transcript replays',async()=>{
 const base=baseline.snapshot(),commands=Object.fromEntries(Object.entries(base.state.venues).map(([id,v])=>[id,v.commands]));
 for(let run=0;run<2;run++){
  const frames={};
  for(const [id,wire] of Object.entries(commands)){
   const r=spawnSync(native,[],{input:wire.map(c=>c.join(' ')).join('\n')+'\n',encoding:'utf8',maxBuffer:32e6});
   assert.equal(r.status,0,r.stderr);frames[id]=r.stdout.trim().split('\n').map(JSON.parse);
   const wasm=await engineFactory(id);for(const [i,c] of wire.entries())assert.deepEqual(wasm.submit(c),frames[id][i]);
  }
  const cursor={};
  const kernel=await createKernel({engineFactory:id=>{cursor[id]=0;return {submit:c=>{const i=cursor[id]++;assert.deepEqual(c,commands[id][i]);return frames[id][i];}};}});
  kernel.step(10000);assert.equal(kernel.snapshot().digest,base.digest);
  for(const id of Object.keys(commands))assert.equal(cursor[id],commands[id].length);
 }
 parity={status:'passed',commands:Object.values(commands).reduce((n,v)=>n+v.length,0),runs:2,logicalSHA256:logicalSha(base.state)};
});
const s=baseline.snapshot(),v=baseline.view();
const report={version:1,seed:v.seed,checks:groups,parity,defaultDay:{steps:v.steps,events:v.eventCount,trades:v.metrics.trades,volume:v.metrics.volume,ledger:baseline.audit(),
 phaseHistory:v.phaseHistory,checkpointBytes:Buffer.byteLength(JSON.stringify(s)),logicalSHA256:logicalSha(s.state)},scope:'Native parity replays the observed synthetic command sequence per venue and feeds native frames into two new schedulers.'};
if(process.argv.includes('--record'))writeFileSync(new URL('kernel-verification.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
