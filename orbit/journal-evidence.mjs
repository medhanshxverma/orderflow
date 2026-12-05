import {writeFileSync} from 'node:fs';
import {createKernel,ROUTERS} from '../public/orbit/kernel.mjs';
import {engineFactory,logicalSha} from './headless.mjs';
const build=async cfg=>{const k=await createKernel({engineFactory,config:cfg});k.step(10000);return k;};
const k=await build({}),state=k.snapshot().state,events=state.events;
const trade=events.find(e=>e.eventType==='trade'&&e.buyerId==='institution'&&e.origin==='cpp-continuous');
const receipt=events.find(e=>e.eventType==='fill-delivered'&&e.participantId==='institution'&&e.tradeId===trade.tradeId);
const map=new Map(events.map(e=>[e.eventId,e]));
const stack=[trade.eventId],ancestry=new Set();
while(stack.length){const id=stack.pop();if(ancestry.has(id))continue;ancestry.add(id);stack.push(...map.get(id).parentEventIds);}
function latest(type,actor=null,venue=null){
 const selected=events.filter(e=>ancestry.has(e.eventId)&&e.eventType===type&&(!actor||e.participantId===actor)&&(!venue||e.venueId===venue));return selected.at(-1);
}
const signal=latest('agent-decision','institution'),obs=signal.parentEventIds.map(id=>map.get(id)).find(e=>e?.eventType==='market-data-delivered');
const pub=map.get(obs.parentEventIds[0]),q=pub.parentEventIds.map(id=>map.get(id)).find(e=>e?.venueId===trade.venueId);
const chain=[map.get(q.parentEventIds[0]),q,pub,obs,signal,latest('order-sent','institution'),latest('order-arrived','institution'),trade,receipt];
const bins={};for(const v of ['OFX','LUX','ARC'])bins[v]=Array.from({length:22},()=>0);
events.filter(e=>e.eventType==='trade').forEach(e=>bins[e.venueId][Math.floor(e.simTime/20)]+=e.quantity);
const auctions=events.filter(e=>e.eventType==='auction-cross'&&e.simTime===22);
const byRouter=[];
for(const seed of [19,37,71,97,137,173,229,311])for(const router of ROUTERS){
 const k=await build({seed,router,parentQuantity:40}),v=k.view(),p=v.metrics.parent;
 byRouter.push({seed,router,filled:p.filled,quantity:p.quantity,shortfall:p.shortfall,allocation:p.venueAllocation});
}
const report={schemaVersion:1,scope:'Bounded synthetic kernel journal',seed:state.seed,logicalSHA256:logicalSha(state),
 timeline:{binWidth:20,volume:bins,totals:k.view().venues.map(v=>({venue:v.id,shares:v.volume,executions:v.trades})),phaseHistory:state.phaseHistory},
 trade,trace:chain,auctionReference:events.filter(e=>e.eventType==='reference-update'&&e.simTime<=22).at(-1)?.price??1000000,auction:auctions,routerTrials:byRouter};
writeFileSync(new URL('journal-evidence.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({timeline:report.timeline.totals,trace:chain.map(e=>[e.eventId,e.eventType,e.simTime]),auction:auctions.map(e=>[e.venueId,e.quantity,e.price])}));
