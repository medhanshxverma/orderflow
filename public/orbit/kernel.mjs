import {REFERENCE,VENUES,POLICIES,ROUTERS,scenarioNames,scenarios,integer,boundedConfig,stream,draw,pushTask,popTask,clearing,selfCross,ranked,plannedQuantity,feeRate,fnv,canonical} from './kernel-rules.mjs';
export {scenarioNames,scenarios,POLICIES,ROUTERS,clearing};
const clone=x=>structuredClone(x);
const roles={'maker-1':'Market maker','maker-2':'Market maker',taker:'Liquidity taker',fundamental:'Fundamental trader',
 momentum:'Momentum trader',reversion:'Mean-reversion trader',institution:'Institutional execution',noise:'Noise trader',research:'Research agent',human:'Human participant'};
const OPEN=22;
const START=52;
const INITIAL_CASH=1_000_000_000;
const INITIAL_QTY=140;
const tick=p=>Math.max(100,Math.round(p/100)*100);
const terminal=new Set(['Filled','Expired','Cancelled','Rejected']);
const active=o=>!terminal.has(o.status);
const crossPhase=phase=>['Pre-open','Interruption','Closing auction'].includes(phase);
const safeId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(id);
const boundedAmount=(n,key)=>integer(n,0,Number.MAX_SAFE_INTEGER,key);
function setup(config){
 const actors={...roles};for(let i=0;i<config.extraNoise;i++)actors['noise-'+(i+1)]='Noise trader';
 const participants={};
 for(const [id,role] of Object.entries(actors)){
  participants[id]={id,role,cash:INITIAL_CASH,inventory:INITIAL_QTY,reservedCash:0,reservedInventory:0,basis:INITIAL_QTY*REFERENCE,
   fees:0,realized:0,executed:0,orders:[],executions:[],decisionHistory:[],rng:stream(config.seed,'decide/'+id),networkRng:stream(config.seed,'network/'+id),
   knownInventory:INITIAL_QTY,knownOrderSequence:{},knownWorking:[],knownOutstanding:0,knownFilled:0,observed:{time:0,phase:'Pre-open',venues:{},reference:REFERENCE,mid:REFERENCE,previousMid:REFERENCE,volume:0,eventId:null},
   riskLimits:{maxOrderQuantity:300,maxInventory:1000},informationLatency:config.latency+(id.length%3),executionLatency:config.latency+(id.length%2)};
 }
 const venues=Object.fromEntries(VENUES.map((id,i)=>[id,{id,book:[],commands:[],auction:[],feeBps:config.feeBps+i,latency:config.latency+i,
  dataLatency:1+i,volume:0,notional:0,trades:0,last:REFERENCE,lastAuction:null}]));
 return {version:1,sessionId:'orbit-'+config.seed,branchId:'main',ancestry:[],time:0,steps:0,phase:'Pre-open',done:false,seed:config.seed,initial:clone(config),config,
  seq:0,activeSeq:0,eventSeq:0,orderSeq:0,tradeSeq:0,queue:[],rng:stream(config.seed,'exogenous'),events:[],orders:{},venues,participants,
  reference:REFERENCE,fees:0,volume:0,notional:0,rejections:0,history:[],phaseHistory:[],inputs:[],marketEvents:[],consolidated:{},exogenous:[],lastMark:REFERENCE,haltCount:0,
  parent:{quantity:config.parentQuantity,filled:0,notional:0,fees:0,arrivalPrice:null,deadline:config.horizon-40,firstFillTime:null,completionTime:null,
    baselineVolume:0,baselineNotional:0,endVolume:null,endNotional:null,endMark:null,venueAllocation:Object.fromEntries(VENUES.map(v=>[v,0]))}};
}
function top(v){
 const bid=v.book.filter(o=>o.side===0).reduce((p,o)=>Math.max(p,o.price),0)||null;
 const ask=v.book.filter(o=>o.side===1).reduce((p,o)=>Math.min(p,o.price),Infinity);
 return {bid,ask:ask===Infinity?null:ask,bidSize:v.book.reduce((n,o)=>n+(o.side===0&&o.price===bid?o.shown:0),0),askSize:v.book.reduce((n,o)=>n+(o.side===1&&o.price===ask?o.shown:0),0)};
}
function consolidated(venues,fallback){
 const qs=Object.values(venues);
 const bids=qs.map(q=>q.bid).filter(Number.isFinite),asks=qs.map(q=>q.ask).filter(Number.isFinite);
 return bids.length&&asks.length?(Math.max(...bids)+Math.min(...asks))/2:fallback;
}
async function graphAPI(){return import('./research-graph.mjs');}

export async function createKernel({engineFactory,config={}}){
 if(typeof engineFactory!=='function')throw Error('A venue matcher factory is required');
 const graph=config.graph!=null?await graphAPI():null;
 const c=boundedConfig(config,g=>graph.validateGraph(g));
 const engines=Object.fromEntries(await Promise.all(VENUES.map(async v=>[v,await engineFactory(v)])));
 if(new Set(Object.values(engines)).size!==VENUES.length)throw Error('Venues require independent matcher instances');
 const s=setup(c);
 function event(eventType,fields={}){
  if(s.events.length>=40000)throw Error('Session event budget exceeded');
  const e={schemaVersion:1,sessionId:s.sessionId,branchId:s.branchId,eventId:'e'+(++s.eventSeq),parentEventIds:[],correlationId:null,simTime:s.time,
   schedulerSequence:s.activeSeq,participantId:null,venueId:null,instrumentId:'ORB',commandId:null,orderId:null,tradeId:null,messageType:eventType,eventType,
   quantity:null,price:null,source:'scheduler',destination:'market',status:'recorded',accountingRefs:[],...fields};
  e.correlationId??=e.orderId??e.eventId;
  s.events.push(e);return e.eventId;
 }
 const parents=(...ids)=>[...new Set(ids.filter(Boolean))];
 const schedule=(delay,kind,data)=>pushTask(s,s.time+integer(delay,1,3000,'positive delay'),kind,data);
 const deadline=()=>s.parent.deadline;
 const quoteMap=()=>Object.fromEntries(Object.entries(s.venues).map(([id,v])=>[id,{id,...top(v),volume:v.volume,last:v.last,feeBps:v.feeBps,latency:v.latency,phase:s.phase}]));
 function mark(){return consolidated(quoteMap(),s.lastMark);}
 function receipt(o,parentId,closed=false){
  const a=s.participants[o.participantId];
  schedule(a.executionLatency,'report',{actor:a.id,id:o.id,status:o.status,closed,quantity:o.quantity,filled:o.filled,parentId});
 }
 const orderFields=o=>({orderId:o.id,participantId:o.participantId,venueId:o.venueId,side:o.side,quantity:o.remaining,price:o.price,correlationId:o.parentId??o.id});
 function reserve(o,n){
  const a=s.participants[o.participantId],v=s.venues[o.venueId],diff=n-o.reserved;
  if(o.side==='buy')a.reservedCash+=diff*(o.price+feeRate(o.price,v.feeBps));
  else a.reservedInventory+=diff;
  o.reserved=n;
 }
 function endOrder(o,status,parentId){
  reserve(o,0);o.status=status;
  const e=event('order-'+status.toLowerCase(),{...orderFields(o),source:o.venueId,destination:o.participantId,status,parentEventIds:parents(parentId)});
  if(status==='Rejected')s.rejections++;
  receipt(o,e,true);return e;
 }
 function risk(a,side,price,q,v){
  if(q>a.riskLimits.maxOrderQuantity)return 'order quantity limit';
  if(side==='buy'){
   if(q*(price+feeRate(price,v.feeBps))>a.cash-a.reservedCash)return 'available cash';
   const pending=a.orders.reduce((n,id)=>{const o=s.orders[id];return n+(active(o)&&o.side==='buy'?o.reserved:0);},0);
   if(a.inventory+pending+q>a.riskLimits.maxInventory)return 'position limit';
  }else if(q>a.inventory-a.reservedInventory)return 'available inventory';
  return null;
 }
 function send(a,venueId,side,quantity,price,kind='limit',parentId=null,extra={}){
  const v=s.venues[venueId];
  integer(quantity,1,300,'quantity');integer(price,100,100000000,'price');
  if(!v||!['buy','sell'].includes(side)||price%100)throw Error('Invalid order');
  const id=String(++s.orderSeq),o={id,participantId:a.id,venueId,side,quantity,remaining:quantity,filled:0,price,kind,peak:extra.peak??0,
   tif:extra.tif??(kind==='market'?'IOC':'GTC'),parentId:a.id==='institution'?'parent-1':null,status:'Pending',arrival:0,reserved:0,created:s.time,lastEvent:null};
  const issue=risk(a,side,price,quantity,v);
  s.orders[id]=o;a.orders.push(id);
  if(a.id==='institution')a.knownOutstanding+=quantity;
  const e=event('order-sent',{...orderFields(o),source:a.id,destination:venueId,parentEventIds:parents(parentId),status:'in flight',orderType:kind});
  o.lastEvent=e;
  const parentRoom=a.id==='institution'?s.parent.quantity-s.parent.filled-a.orders.reduce((n,k)=>n+(k!==id&&active(s.orders[k])?s.orders[k].reserved:0),0):Infinity;
  if(issue||quantity>parentRoom){const rejection=event('risk-rejected',{...orderFields(o),reason:issue??'parent outstanding limit',parentEventIds:[e],source:'risk',destination:a.id});endOrder(o,'Rejected',rejection);return o;}
  reserve(o,quantity);
  schedule(v.latency+Math.floor(2*draw(a,'networkRng')),'arrive',{id,parentId:e});
  return o;
 }
 function applyFill(buy,sell,qty,price,v,parentId,origin,engineSequence){
  if(buy.participantId===sell.participantId||qty<=0||qty>Math.min(buy.remaining,sell.remaining)||price>buy.price||price<sell.price)throw Error('Fill invariant');
  const gross=boundedAmount(qty*price,'notional'),fee=qty*feeRate(price,v.feeBps);
  const b=s.participants[buy.participantId],a=s.participants[sell.participantId],tradeId='t'+(++s.tradeSeq);
  for(const o of [buy,sell]){o.remaining-=qty;o.filled+=qty;reserve(o,o.remaining);o.status=o.remaining?'Partial':'Filled';}
  b.cash-=gross+fee;b.inventory+=qty;b.basis+=gross;
  const released=qty===a.inventory?a.basis:Math.floor(a.basis*qty/a.inventory);
  a.cash+=gross-fee;a.realized+=gross-released;a.basis-=released;a.inventory-=qty;
  for(const p of [a,b]){p.fees+=fee;p.executed+=qty;p.executions.push(tradeId);}
  s.fees+=fee*2;s.volume+=qty;s.notional+=gross;v.volume+=qty;v.notional+=gross;v.trades++;v.last=price;s.lastMark=price;
  const e=event('trade',{...orderFields(buy),price,quantity:qty,tradeId,source:v.id,destination:b.id,participantId:b.id,buyerId:b.id,sellerId:a.id,
   buyOrderId:buy.id,sellOrderId:sell.id,orderId:buy.id,counterOrderId:sell.id,origin,engineSequence,commandId:engineSequence===null?null:String(v.commands.length),accountingRefs:[b.id,a.id,'fees'],feeEach:fee,
   parentEventIds:parents(parentId,buy.lastEvent,sell.lastEvent)});
  for(const [o,p,delta] of [[buy,b,qty],[sell,a,-qty]]){
   o.lastEvent=e;schedule(p.executionLatency,'fill-report',{actor:p.id,delta,tradeId,parentId:e});
   if(o.parentId){const m=s.parent;m.filled+=qty;m.notional+=gross;m.fees+=fee;m.venueAllocation[v.id]+=qty;
    m.firstFillTime??=s.time;if(m.filled===m.quantity)m.completionTime=s.time;if(m.filled>m.quantity)throw Error('Parent overfill');}
  }
  return e;
 }
 function submit(v,wire){
  const cmd=[String(v.commands.length+1),...wire];if(v.commands.length>=3800)throw Error('Bounded venue command limit');
  const frame=engines[v.id].submit(cmd);v.commands.push(cmd);v.book=frame.book.map(o=>({...o,participantId:s.orders[o.id].participantId}));
  return {cmd,frame};
 }
 function arrive(o,parentId){
  if(!active(o))return;
  const v=s.venues[o.venueId];o.arrival=s.activeSeq;
  const e=event('order-arrived',{...orderFields(o),source:o.participantId,destination:v.id,parentEventIds:[parentId],delay:s.time-o.created});o.lastEvent=e;
  const resting=crossPhase(s.phase)?v.auction.map(id=>s.orders[id]):v.book.map(r=>s.orders[r.id]);
  let reason=null;
  if(s.phase==='Closed'||(o.parentId&&s.time>=deadline()))reason='closed or parent deadline';
  else if(Math.abs(o.price-s.reference)>s.config.band)reason='synthetic price band';
  else if(selfCross(o,resting))reason='incoming would cross own order';
  else if(crossPhase(s.phase)&&(o.kind!=='limit'||o.tif!=='GTC'||o.peak))reason='cross accepts plain limits';
  if(reason){const r=event('venue-rejected',{...orderFields(o),reason,source:v.id,destination:o.participantId,parentEventIds:[e]});endOrder(o,'Rejected',r);return;}
  if(crossPhase(s.phase)){v.auction.push(o.id);o.status='Auction';o.lastEvent=event('auction-collected',{...orderFields(o),parentEventIds:[e],source:v.id,destination:'auction'});receipt(o,o.lastEvent);return;}
  const tif={GTC:0,IOC:1,FOK:2,POST:3}[o.tif];
  const {frame,cmd}=submit(v,[0,o.id,o.side==='buy'?0:1,o.price,o.quantity,tif,o.peak]);
  let last=e;
  for(const ev of frame.events){
   if(ev.kind==='trade'){
    const rest=s.orders[ev.other],buy=o.side==='buy'?o:rest,sell=o.side==='sell'?o:rest;
    last=applyFill(buy,sell,ev.qty,ev.price,v,last,'cpp-continuous',ev.seq);
    if(!rest.remaining)receipt(rest,last,true);
   }else{
    const affected=s.orders[ev.id]??o;
    last=event('engine-'+ev.kind,{...orderFields(affected),price:ev.price,quantity:ev.qty,engineSequence:ev.seq,commandId:cmd[0],source:v.id,destination:affected.participantId,parentEventIds:[last]});
   }
  }
  o.lastEvent=last;
  if(frame.result!=='ok'){endOrder(o,'Rejected',last);return;}
  if(!o.remaining){receipt(o,last,true);return;}
  if(v.book.some(r=>r.id===o.id)){o.status=o.filled?'Partial':'Working';receipt(o,last);}
  else endOrder(o,'Expired',last);
 }
 function cancel(o,parentId){
  if(!o||!active(o))return;
  const v=s.venues[o.venueId];
  if(o.status==='Auction')v.auction=v.auction.filter(id=>id!==o.id);
  else if(v.book.some(r=>r.id===o.id)){
   const {frame}=submit(v,[2,o.id,0,0,0,0,0]);if(frame.result!=='ok')throw Error('Cancel mismatch');
  }
  endOrder(o,'Cancelled',parentId);
 }
 function replace(o,d){
  const a=s.participants[o.participantId],v=s.venues[o.venueId];
  const reject=reason=>event('replace-rejected',{...orderFields(o),reason,source:v.id,destination:a.id,parentEventIds:[d.parentId]});
  if(!active(o)||!['Auction','Working','Partial'].includes(o.status)){reject('Order is no longer working');return;}
  if(Math.abs(d.price-s.reference)>s.config.band){reject('Synthetic price band');return;}
  const others=(o.status==='Auction'?v.auction:v.book.map(r=>r.id)).filter(id=>id!==o.id).map(id=>s.orders[id]);
  if(selfCross({...o,price:d.price},others)){reject('Incoming would cross own order');return;}
  const oldRemaining=o.remaining;reserve(o,0);
  const limit=risk(a,o.side,d.price,d.quantity,v);
  if(limit){reserve(o,oldRemaining);reject(limit);return;}
  const originalPrice=o.price;
  let frame=null;
  if(o.status!=='Auction'){
   frame=submit(v,[3,o.id,o.side==='buy'?0:1,d.price,d.quantity,0,0]).frame;
   if(frame.result!=='ok'){reserve(o,oldRemaining);reject(frame.result);return;}
  }
  if(d.price!==originalPrice||d.quantity>oldRemaining)o.arrival=s.activeSeq;
  o.price=d.price;o.remaining=d.quantity;o.quantity=o.filled+d.quantity;reserve(o,d.quantity);
  let last=event('order-replaced',{...orderFields(o),source:v.id,destination:a.id,parentEventIds:parents(o.lastEvent,d.parentId)});
  if(frame){
   for(const ev of frame.events){
    if(ev.kind==='trade'){
     const r=s.orders[ev.other];
     last=applyFill(o.side==='buy'?o:r,o.side==='sell'?o:r,ev.qty,ev.price,v,last,'cpp-continuous',ev.seq);
     if(!r.remaining)receipt(r,last,true);
    }else{
     const affected=s.orders[ev.id]??o;
     last=event('engine-'+ev.kind,{...orderFields(affected),price:ev.price,quantity:ev.qty,engineSequence:ev.seq,commandId:String(v.commands.length),source:v.id,destination:affected.participantId,parentEventIds:[last]});
    }
   }
   if(o.remaining)o.status=o.filled?'Partial':'Working';
  }
  o.lastEvent=last;receipt(o,last,!o.remaining);
 }
 function route(a,side,quantity,parentId){
  if(s.time-a.observed.time>70)return;
  const list=ranked(a.observed.venues,side,s.config.router).filter(v=>s.time-v.asOf<=70);let remaining=quantity;
  for(const v of list){
   const size=side==='buy'?v.askSize:v.bidSize;
   const child=s.config.router==='split'?Math.min(remaining,size):remaining;
   if(child){const price=tick(side==='buy'?v.ask+500:v.bid-500);send(a,v.id,side,child,price,'market',parentId);remaining-=child;}
   if(!remaining||s.config.router!=='split')break;
  }
 }
 function collectSeeds(tag,parentId){
  VENUES.forEach((id,i)=>{
   const buy=s.participants['maker-1'],sell=s.participants['maker-2'],n=s.config.liquidity+i*2;
   for(const [p,side] of [[buy,'buy'],[sell,'sell']]){
    const px=p.observed.reference;
    send(p,id,side,n,tick(px+(side==='buy'?100:-100)),'limit',parentId);
   }
  });
 }
 function quoteSeed(parentId){
  VENUES.forEach((id,i)=>{
   const n=s.config.liquidity+i;
   for(const [actor,side,mult] of [['maker-1','buy',-1],['maker-2','sell',1]]){
    const a=s.participants[actor];send(a,id,side,n,tick(a.observed.reference+mult*(i+1)*100),'limit',parentId);
   }
  });
 }
 function cross(v,parentId,label){
  const orders=v.auction.map(id=>s.orders[id]).filter(active),result=clearing(orders,s.reference);
  const e=event('auction-cross',{venueId:v.id,source:'auction',destination:v.id,parentEventIds:parents(parentId,...orders.map(o=>o.lastEvent)),price:result.price,quantity:result.quantity,
   imbalance:result.imbalance,candidates:result.candidates});
  v.lastAuction={...result,time:s.time,eventId:e,phase:label};
  for(const f of result.fills)applyFill(s.orders[f.buy],s.orders[f.sell],f.quantity,f.price,v,e,'uniform-price-auction',null);
  for(const o of orders){if(o.remaining)endOrder(o,'Expired',e);else receipt(o,e,true);}
  v.auction=[];
 }
 function phase(name){
  const previous=s.phase;
  if(name==='Continuous'){
   const label=previous==='Pre-open'?'Opening auction':'Reopening auction';
   s.phase=label;const start=event('session-phase',{phase:label,previous,source:'session',destination:'venues'});
   s.phaseHistory.push({time:s.time,phase:label,eventId:start});
   for(const v of Object.values(s.venues))cross(v,start,label);
  }
  s.phase=name;
  const e=event('session-phase',{phase:name,previous,source:'session',destination:'venues'});s.phaseHistory.push({time:s.time,phase:name,eventId:e});
  if(name==='Continuous'){
   quoteSeed(e);
  }else if(name==='Closing auction'||name==='Interruption'){
   for(const v of Object.values(s.venues))for(const r of [...v.book])cancel(s.orders[r.id],e);
   collectSeeds(name,e);
  }else if(name==='Closed'){
   for(const v of Object.values(s.venues))cross(v,e,'Closing auction');
   for(const o of Object.values(s.orders))if(active(o))cancel(o,e);
  }
 }
 function publish(){
  if(s.phase==='Closed')return;
  const venues=clone(s.consolidated),mid=consolidated(venues,s.history.at(-1)?.mid??REFERENCE);
  const delivered=Object.fromEntries(Object.entries(venues).map(([id,{owners,levels,outstanding,...quote}])=>[id,quote]));
  const packet={time:s.time,venues:delivered,reference:s.reference,mid,volume:Object.values(venues).reduce((n,v)=>n+v.volume,0),phase:s.phase};
  packet.eventId=event('market-data-published',{source:'consolidator',destination:'subscribers',price:mid,quantity:s.volume,parentEventIds:Object.values(venues).map(q=>q.eventId)});
  s.marketEvents.push(packet);
  const idx=s.marketEvents.length-1;
  for(const a of Object.values(s.participants))schedule(a.informationLatency,'deliver',{actor:a.id,idx});
  const ofx=venues.OFX??{bid:null,ask:null};
  const levels=Object.values(venues).flatMap(v=>v.levels);
  const bidDepth=levels.reduce((n,r)=>n+(r[1]===0?r[3]:0),0),askDepth=levels.reduce((n,r)=>n+(r[1]===1?r[3]:0),0);
  s.history.push({time:s.time,bid:ofx.bid,ask:ofx.ask,mid,reference:s.reference,volume:s.volume,depth:bidDepth+askDepth,levels,bidDepth,askDepth,
   outstanding:Object.values(venues).reduce((n,v)=>n+v.outstanding,0),activeParticipants:new Set(Object.values(venues).flatMap(v=>v.owners)).size,queued:s.queue.length});
  if(s.time+12<s.config.horizon)schedule(12,'publish',{});
 }
 function decide(a){
  const obs=a.observed,mid=obs.mid,r=draw(a,'rng'),seq=a.decisionHistory.length;
  let action='hold',graphResult=null;
  const venue=VENUES[(seq+(a.id==='maker-2'?1:0))%3],v=obs.venues[venue];
  const decisions=[];
  if(obs.phase==='Continuous'){
   if(a.role==='Market maker'){
    const own=a.knownWorking[0];
    if(a.knownWorking.length>=3&&own)decisions.push({cancel:own});
    const skew=tick(obs.reference+(INITIAL_QTY-a.knownInventory)*6);
    const side=(seq+(a.id==='maker-1'?0:1))%2?'sell':'buy';
    const distance=(1+Math.floor(r*4))*100;
    decisions.push({side,quantity:s.config.liquidity,price:tick(skew+(side==='buy'?-distance:distance)),venue});
   }else if(a.id==='institution'){
    if(s.time>=START&&s.time<deadline()&&s.parent.arrivalPrice!==null){
     const prices=ranked(obs.venues,'buy',s.config.router);
     if(prices.length){
      const q=prices[0],progress=(s.time-START)/(deadline()-START);
      const qty=plannedQuantity(s.config.policy,s.parent.quantity,progress,a.knownFilled,a.knownOutstanding,
       Math.max(0,obs.volume-(a.observedStartVolume??obs.volume)),q.ask-(q.bid??q.ask));
      if(qty)decisions.push({side:'buy',quantity:qty});
     }
    }
   }else{
    let side=null;
    if(a.role==='Liquidity taker')side=r<.5?'buy':'sell';
    if(a.role==='Fundamental trader'&&mid!==obs.reference)side=obs.reference>mid?'buy':'sell';
    if(a.role==='Momentum trader'&&mid!==obs.previousMid)side=mid>obs.previousMid?'buy':'sell';
    if(a.role==='Mean-reversion trader'&&mid!==REFERENCE)side=mid<REFERENCE?'buy':'sell';
    if(a.role==='Noise trader')side=r<.5?'sell':'buy';
    if(a.role==='Research agent'&&v&&v.bid!==null&&v.ask!==null){
     if(s.config.graph&&graph){graphResult=graph.evaluateGraph(s.config.graph,{...v,inventory:a.knownInventory});side=graphResult.side;}
     else{const imbalance=(v.bidSize-v.askSize)/Math.max(1,v.bidSize+v.askSize);side=imbalance>.15?'buy':imbalance<-.15?'sell':null;
      graphResult={signal:imbalance,threshold:.15,reason:'delivered top-level depth imbalance'};}
    }
    if(side){
     const quantity=Math.max(1,Math.min(300,graphResult?.quantity??(1+Math.floor(draw(a,'rng')*7))));
     if(a.role==='Noise trader'&&r>.65)decisions.push({side,quantity,price:tick(mid+(side==='buy'?-300:300)),venue});
     else decisions.push({side,quantity});
    }
   }
  }
  if(decisions.length)action=decisions.map(d=>d.cancel?'cancel':d.side+' '+d.quantity).join(', ');
  const id=event('agent-decision',{participantId:a.id,source:a.id,destination:'router',parentEventIds:parents(obs.eventId,a.lastReport),
   action,observedTime:obs.time,observedInventory:a.knownInventory,graph:graphResult});
  a.decisionHistory.push(id);
  for(const d of decisions){
   if(d.cancel)schedule(s.config.latency,'cancel',{id:d.cancel,actor:a.id,parentId:id});
   else if(d.price)send(a,d.venue,d.side,d.quantity,d.price,'limit',id);
   else route(a,d.side,d.quantity,id);
  }
  const gap=s.config.decisionLatency+(a.role==='Market maker'?11:a.id==='institution'?12:18)+Math.floor(draw(a,'rng')*8);
  if(s.time+gap<s.config.horizon-18)schedule(gap,'decide',{actor:a.id});
 }
 function handle(t){
  const d=t.data;
  switch(t.kind){
   case 'phase':phase(d.name);break;
   case 'sample':{
    const v=s.venues[d.id],q={id:v.id,...top(v),volume:v.volume,last:v.last,feeBps:v.feeBps,latency:v.latency,phase:s.phase,asOf:s.time};
    const levels=new Map();
    for(const row of v.book){const k=row.side+'-'+row.price;const level=levels.get(k)??[v.id,row.side,row.price,0];level[3]+=row.shown;levels.set(k,level);}
    q.levels=[...levels.values()];q.owners=[...new Set(v.book.map(r=>r.participantId))];q.outstanding=v.book.length;
    const parentId=event('venue-quote',{source:v.id,destination:'consolidator',venueId:v.id});
    schedule(v.dataLatency,'quote-ingest',{q,parentId});
    if(s.time+12<s.config.horizon)schedule(12,'sample',{id:v.id});break;
   }
   case 'quote-ingest':{
    const q=d.q;
    q.eventId=event('venue-quote-delivered',{venueId:q.id,source:q.id,destination:'consolidator',observationTime:q.asOf,delay:s.time-q.asOf,parentEventIds:[d.parentId]});
    s.consolidated[q.id]=q;break;
   }
   case 'publish':publish();break;
   case 'deliver':{
    const a=s.participants[d.actor],p=s.marketEvents[d.idx];
    const id=event('market-data-delivered',{source:'consolidator',destination:a.id,participantId:a.id,parentEventIds:[p.eventId],observationTime:p.time,delay:s.time-p.time});
    if(p.time>=a.observed.time)a.observed={...p,previousMid:a.observed.mid,eventId:id};
    if(s.time>=START&&a.observedStartVolume===undefined)a.observedStartVolume=p.volume;
    break;
   }
   case 'arrive':arrive(s.orders[d.id],d.parentId);break;
   case 'replace':replace(s.orders[d.id],d);break;
   case 'cancel':{const o=s.orders[d.id];if(o?.participantId===d.actor)cancel(o,d.parentId);break;}
   case 'decide':decide(s.participants[d.actor]);break;
   case 'report':{
    const a=s.participants[d.actor],o=s.orders[d.id];
    const sequence=Number(d.parentId.slice(1));
    if(sequence>(a.knownOrderSequence[d.id]??0)){
     a.knownOrderSequence[d.id]=sequence;
     if(d.closed)a.knownWorking=a.knownWorking.filter(id=>id!==d.id);
     else if(!a.knownWorking.includes(d.id))a.knownWorking.push(d.id);
    }
    if(o.parentId&&d.closed)a.knownOutstanding-=d.quantity;
    a.lastReport=event('execution-report',{source:o.venueId,destination:a.id,participantId:a.id,orderId:o.id,quantity:d.filled,status:d.status,parentEventIds:[d.parentId]});
    break;
   }
   case 'fill-report':{
    const a=s.participants[d.actor];a.knownInventory+=d.delta;
    if(a.id==='institution')a.knownFilled+=d.delta;
    a.lastReport=event('fill-delivered',{source:'clearing',destination:a.id,participantId:a.id,tradeId:d.tradeId,quantity:Math.abs(d.delta),parentEventIds:[d.parentId]});break;
   }
   case 'reference':{
    const delta=(Math.floor(draw(s,'rng')*3)-1)*100+(d.shock?s.config.shock:0);
    s.reference=tick(s.reference+delta);
    const id=event(d.shock?'synthetic-news':'reference-update',{price:s.reference,source:'reference-process',destination:'publisher',change:delta});
    s.exogenous.push({time:s.time,price:s.reference,eventId:id});
    if(s.time+32<s.config.horizon-30)schedule(32,'reference',{shock:!d.shock&&s.time+32>=s.config.horizon/2&&s.time<s.config.horizon/2});
    break;
   }
   case 'parent-start':s.parent.arrivalPrice=mark();s.parent.baselineVolume=s.volume;s.parent.baselineNotional=s.notional;
    event('parent-arrival',{participantId:'institution',source:'mandate',destination:'institution',correlationId:'parent-1',quantity:s.parent.quantity,price:s.parent.arrivalPrice});break;
   case 'parent-stop':s.parent.endVolume=s.volume;s.parent.endNotional=s.notional;s.parent.endMark=mark();
    event('parent-deadline',{participantId:'institution',source:'mandate',destination:'institution',correlationId:'parent-1',quantity:s.parent.quantity-s.parent.filled,price:s.parent.endMark});break;
   default:throw Error('Unknown scheduler entry');
  }
 }
 function audit(){
  let cash=s.fees,shares=0,reservations=0;
  for(const a of Object.values(s.participants)){
   cash+=a.cash;shares+=a.inventory;
   for(const n of [a.cash,a.inventory,a.reservedCash,a.reservedInventory,a.knownOutstanding])boundedAmount(n,'ledger');
   if(a.cash<a.reservedCash||a.inventory<a.reservedInventory)throw Error('Unsecured obligation');
   let rc=0,ri=0;
   for(const id of a.orders){const o=s.orders[id];if(o.side==='buy')rc+=o.reserved*(o.price+feeRate(o.price,s.venues[o.venueId].feeBps));else ri+=o.reserved;}
   if(rc!==a.reservedCash||ri!==a.reservedInventory)throw Error('Reservation ledger mismatch');
   reservations+=rc+ri;
  }
  const n=Object.keys(s.participants).length;
  if(cash!==INITIAL_CASH*n||shares!==INITIAL_QTY*n)throw Error('Conservation invariant');
  if(s.done&&reservations)throw Error('Terminal obligations');
  return {cash,shares,feeAccount:s.fees,participants:n};
 }
 function advance(n){
  integer(n,0,10000,'step count');
  for(let i=0;i<n&&!s.done;i++){
   if(++s.steps>10000)throw Error('Session scheduler bound');
   const t=popTask(s.queue);
   if(!t||t.time<s.time)throw Error('Scheduler monotonicity');
   s.time=t.time;s.activeSeq=t.seq;handle(t);
   if(!s.queue.length){s.done=true;audit();}
  }
 }
 function manual(input){
  if(!input||typeof input!=='object'||s.done||s.phase==='Closed')throw Error('Manual session unavailable');
  if(s.inputs.length>=96)throw Error('External input budget');
  const {orderType='limit',venueId='OFX',side='buy',quantity=1,price,orderId,peak=0,tif=orderType==='market'?'IOC':'GTC'}=input;
  if(!VENUES.includes(venueId)||!['limit','market','cancel','replace'].includes(orderType)||!['buy','sell'].includes(side))throw Error('Invalid manual instruction');
  const a=s.participants.human;
  let target=null;
  if(orderType==='replace'||orderType==='cancel'){
   target=s.orders[String(orderId)];if(target?.participantId!=='human'||target.venueId!==venueId||!active(target))throw Error('Unknown working human order');
  }
  let px=price;
  if(orderType!=='cancel'){
   integer(quantity,1,300,'manual quantity');
   if(orderType==='market'){
    if(tif!=='IOC'||peak)throw Error('Market instructions use a collared IOC');
    const v=a.observed.venues[venueId];if(!v||v[side==='buy'?'ask':'bid']===null)throw Error('No delivered opposite quote');
    px=tick(side==='buy'?v.ask+500:v.bid-500);
   }
   integer(px,100,100000000,'manual price');if(px%100)throw Error('Use a whole price tick');
   integer(peak,0,quantity,'displayed peak');if(!['GTC','IOC','FOK','POST'].includes(tif)||peak&&(tif!=='GTC'||Math.ceil(quantity/peak)>32))throw Error('Invalid duration or peak');
  }
  const normalized={orderType,venueId,side,quantity,price:px??null,orderId:target?.id??null,peak,tif};
  s.inputs.push({at:s.steps,type:'manual',value:normalized});
  const e=event('human-instruction',{source:'human',destination:'gateway',participantId:'human',orderId:target?.id??null,action:orderType});
  if(orderType==='replace')schedule(s.config.latency,'replace',{id:target.id,quantity,price:px,parentId:e});
  else if(orderType==='cancel')schedule(s.config.latency,'cancel',{id:target.id,actor:'human',parentId:e});
  else send(a,venueId,side,quantity,px,orderType==='market'?'market':'limit',e,{peak,tif});
  return view();
 }
 function change(id,overrides){
  if(s.inputs.length>=96)throw Error('External input budget');
  if(!safeId(id)||id===s.branchId||s.ancestry.some(x=>x.branchId===id))throw Error('Choose a new valid branch ID');
  const allowed=['liquidity','latency','decisionLatency','shock','router','policy','band'];
  for(const k of Object.keys(overrides))if(!allowed.includes(k))throw Error('Unsupported branch parameter '+k);
  const next=boundedConfig({...s.config,...overrides},g=>graph.validateGraph(g));
  const old=s.branchId;s.ancestry.push({branchId:old,step:s.steps,time:s.time,overrides:clone(overrides)});
  s.branchId=id;s.config=next;
  for(const [i,v] of Object.values(s.venues).entries())v.latency=next.latency+i;
  for(const a of Object.values(s.participants)){a.informationLatency=next.latency+a.id.length%3;a.executionLatency=next.latency+a.id.length%2;}
  s.inputs.push({at:s.steps,type:'branch',value:{id,overrides:clone(overrides)}});
  event('branch-created',{source:old,destination:id,overrides:clone(overrides)});
 }
 function parentMetrics(){
  const m=s.parent,arrival=m.arrivalPrice,markPrice=m.endMark??mark(),residual=m.quantity-m.filled;
  const vol=(m.endVolume??s.volume)-m.baselineVolume;
  const cost=arrival===null?null:residual*(markPrice-arrival);
  return {...m,residual,completion:m.filled/m.quantity,averagePrice:m.filled?m.notional/m.filled:null,opportunityCost:cost,
   shortfall:arrival===null?null:m.notional-m.filled*arrival+m.fees+cost,vwap:arrival!==null&&vol?((m.endNotional??s.notional)-m.baselineNotional)/vol:null};
 }
 function view(){
  const markPrice=mark(),venues=Object.values(s.venues).map(v=>({id:v.id,...top(v),phase:s.phase,feeBps:v.feeBps,latency:v.latency,
   dataLatency:v.dataLatency,trades:v.trades,volume:v.volume,last:v.last,book:v.book,lastAuction:v.lastAuction,
   indicative:crossPhase(s.phase)?clearing(v.auction.map(id=>s.orders[id]),s.reference):null}));
  const participants=Object.values(s.participants).map(a=>({...a,orders:a.orders.slice(-30),executions:a.executions.slice(-24),decisionHistory:a.decisionHistory.slice(-16),
   availableCash:a.cash-a.reservedCash,availableInventory:a.inventory-a.reservedInventory,markedValue:a.cash+a.inventory*markPrice,unrealized:a.inventory*markPrice-a.basis,
   workingOrders:a.orders.filter(id=>active(s.orders[id])).map(id=>s.orders[id])}));
  return clone({schemaVersion:1,sessionId:s.sessionId,branchId:s.branchId,ancestry:s.ancestry,seed:s.seed,time:s.time,steps:s.steps,phase:s.phase,done:s.done,
   config:s.config,reference:s.reference,venues,participants,orders:Object.values(s.orders).slice(-48),events:s.events.slice(-120),eventCount:s.events.length,
   metrics:{trades:s.tradeSeq,volume:s.volume,fees:s.fees,rejections:s.rejections,mark:markPrice,orders:s.orderSeq,queued:s.queue.length,parent:parentMetrics()},history:s.history,phaseHistory:s.phaseHistory});
 }
 function snapshot(){const state=clone(s);return {version:1,digest:fnv(canonical(state)),state};}
 let failedBoundary=null;
 function usable(){if(failedBoundary)throw Error('Recover the prior simulation boundary');}
 function protectedCall(fn){
  usable();
  const boundary={steps:s.steps,inputs:s.inputs.length,events:s.eventSeq};
  try{return fn();}catch(error){
   if(boundary.steps!==s.steps||boundary.inputs!==s.inputs.length||boundary.events!==s.eventSeq)failedBoundary=boundary;
   throw error;
  }
 }
 const api={ledger(){usable();return clone({events:s.events,orders:Object.values(s.orders)});},view(){usable();return view();},snapshot(){usable();return snapshot();},manual(input){return protectedCall(()=>manual(input));},
  step(n=1){return protectedCall(()=>{advance(n);return view();});},audit(){usable();return audit();},
  get failed(){return failedBoundary!==null;},
  async recover(){
   if(!failedBoundary)throw Error('Session is healthy');
   return replayInputs(engineFactory,s.initial,s.inputs.slice(0,failedBoundary.inputs),failedBoundary.steps);
  },
  async branch(id,overrides={}){usable();const copy=await restoreKernel({engineFactory,snapshot:snapshot()});copy[internal].change(id,overrides);return copy;},
  [internal]:{advance,change,state:s}};
 const initial=event('session-created',{phase:s.phase,source:'session',destination:'venues'});s.phaseHistory.push({time:0,phase:s.phase,eventId:initial});
 collectSeeds(s.phase,initial);
 pushTask(s,OPEN,'phase',{name:'Continuous'});pushTask(s,7,'publish');VENUES.forEach((id,i)=>pushTask(s,1+i,'sample',{id}));pushTask(s,16,'reference',{shock:false});
 pushTask(s,START,'parent-start');pushTask(s,deadline(),'parent-stop');
 if(c.interruption){pushTask(s,Math.floor(c.horizon*.46),'phase',{name:'Interruption'});pushTask(s,Math.floor(c.horizon*.57),'phase',{name:'Continuous'});}
 pushTask(s,c.horizon-18,'phase',{name:'Closing auction'});pushTask(s,c.horizon,'phase',{name:'Closed'});
 Object.values(s.participants).filter(a=>a.id!=='human').forEach((a,i)=>pushTask(s,OPEN+5+i,'decide',{actor:a.id}));
 return api;
}
const internal=Symbol('recovery');
async function replayInputs(engineFactory,config,inputs,steps){
 const api=await createKernel({engineFactory,config}),runtime=api[internal];
 for(const row of inputs){
  integer(row.at,runtime.state.steps,steps,'input position');runtime.advance(row.at-runtime.state.steps);
  if(row.type==='manual')api.manual(row.value);else if(row.type==='branch')runtime.change(row.value.id,row.value.overrides);else throw Error('Unknown checkpoint input');
 }
 runtime.advance(steps-runtime.state.steps);return api;
}
export async function restoreKernel({engineFactory,snapshot}){
 if(snapshot?.version!==1||!snapshot.state||typeof snapshot.digest!=='string')throw Error('Unsupported checkpoint');
 const s=snapshot.state;
 integer(s.steps,0,10000,'checkpoint steps');if(!Array.isArray(s.inputs)||s.inputs.length>96)throw Error('Checkpoint inputs');
 // Bound untrusted structural work before recursive canonical serialization.
 const pending=[[s,0]];let nodes=0,textBytes=0;
 while(pending.length){
  const [node,depth]=pending.pop();
  if(++nodes>1200000||depth>32||textBytes>24000000)throw Error('Checkpoint structural budget');
  if(typeof node==='string'){textBytes+=node.length;continue;}
  if(node===null||typeof node==='boolean'||Number.isFinite(node))continue;
  if(typeof node!=='object')throw Error('Invalid checkpoint value');
  const keys=Object.keys(node);if(keys.length>40000)throw Error('Checkpoint collection limit');
  for(const key of keys){textBytes+=key.length;pending.push([node[key],depth+1]);}
 }
 const serialized=canonical(s);if(serialized.length>24_000_000||fnv(serialized)!==snapshot.digest)throw Error('Checkpoint digest mismatch');
 const api=await replayInputs(engineFactory,s.initial,s.inputs,s.steps);
 if(canonical(api[internal].state)!==serialized)throw Error('Checkpoint replay divergence');
 return api;
}
