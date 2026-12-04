import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {bsm,bounds,impliedVol,tree,monteCarlo,payoff,payoffLimits,futures,calendarPosition} from '../public/quant/pricing.mjs';
import {pairedFixes,portfolioRisk} from '../public/quant/multi-risk.mjs';
import {surfaceData} from '../public/quant/surface.mjs';
import {account,fill,mark,backtest,risk,fxBars,eventBars,orderFlow} from '../public/quant/portfolio.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const close=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}; tolerance ${tol}`);
const tests=[];
function check(name,fn){fn();tests.push(name);}
const base={s:100,k:100,t:1,r:.05,q:0,v:.2,kind:'call'};
const ref=read('./quantlib.json');
let maxPriceError=0;
check('Eight QuantLib European prices and all five Greeks',()=>{
  for(const {inputs,expected} of ref.cases){
    const val=bsm(inputs);
    for(const k in expected)close(val[k],expected[k],3e-5);
    maxPriceError=Math.max(maxPriceError,Math.abs(val.price-expected.price));
  }
});
check('Put-call parity, bounds, IV round trips',()=>{
  for(const k of [75,90,100,110,130])for(const t of [.15,.5,1,5]){
    const o={...base,k,t,q:.02},p={...o,kind:'put'};
    close(bsm(o).price-bsm(p).price,o.s*Math.exp(-o.q*t)-k*Math.exp(-o.r*t),2e-5);
    for(const contract of [o,p]){
      const v=bsm(contract).price,[lo,hi]=bounds(contract);
      assert.ok(v>=lo&&v<=hi);close(impliedVol(contract,v),contract.v,1e-7);
    }
  }
});
check('Finite-difference sensitivities',()=>{
  const analytic=bsm(base);
  for(const [key,greek,sign] of [['s','delta',1],['r','rho',1],['v','vega',1],['t','theta',-1]]){
    const h=.0001, deriv=(bsm({...base,[key]:base[key]+h}).price-bsm({...base,[key]:base[key]-h}).price)/(2*h);
    close(deriv*sign,analytic[greek],.001);
  }
  const h=.1;close((bsm({...base,s:100+h}).price-2*analytic.price+bsm({...base,s:100-h}).price)/(h*h),analytic.gamma,.0001);
});
check('Expiration, deterministic carry, rate and volatility domains',()=>{
  assert.equal(bsm({...base,s:89,t:0}).price,0);
  close(bsm({...base,v:0}).price,100-100*Math.exp(-.05),1e-12);
  for(const o of [{...base,r:Infinity},{...base,v:-1},{...base,t:-1},{...base,s:0}])assert.throws(()=>bsm(o));
  for(const v of [-1,100,NaN])assert.throws(()=>impliedVol(base,v));
  close(futures(base),100*Math.exp(.05),1e-12);
  close(tree({...base,v:0},16,true),bsm({...base,v:0}).price,1e-10);
});
const trees=[16,64,256,1024].map(n=>({steps:n,price:tree(base,n)}));
check('European tree convergence and American exercise',()=>{
  close(trees.at(-1).price,bsm(base).price,.003);
  assert.ok(Math.abs(trees[0].price-bsm(base).price)>Math.abs(trees.at(-1).price-bsm(base).price));
  const put={...base,s:80,kind:'put'};
  assert.ok(tree(put,512,true)>tree(put,512,false));
  close(tree(base,256,true),tree(base,256),1e-8);
});
const mcRuns=[500,2000,8000].map(n=>{
  const start=performance.now(), result=monteCarlo(base,'european',n);
  return {...result,elapsedMs:performance.now()-start};
});
check('Seeded antithetic pair means, barrier monitoring and convergence',()=>{
  const x=mcRuns.at(-1);assert.ok(x.se>0 && x.se<mcRuns[0].se);
  close(x.price,bsm(base).price,4*x.se);
  assert.deepEqual(monteCarlo(base,'asian',100),monteCarlo(base,'asian',100));
  assert.equal(monteCarlo(base,'up-and-out',64,32,42,80).price,0);
  assert.ok(monteCarlo(base,'up-and-out',500).price<=monteCarlo(base,'european',500).price);
});
check('Multi-leg tails and exact linear break-evens',()=>{
  const legs=[{kind:'put',k:95,units:1,premium:3},{kind:'call',k:105,units:1,premium:2}];
  assert.equal(payoff(legs,100),-500);const limits=payoffLimits(legs);
  assert.deepEqual(limits.roots,[90,110]);assert.equal(limits.max,Infinity);assert.equal(limits.min,-500);
});
check('Cash conservation, weighted average cost, partial sale, fees and closed positions',()=>{
  const a=account(10000);
  fill(a,10,100,10);fill(a,10,120,10); fill(a,-5,130,10);
  const m=mark(a,115);close(m.basis,110,1e-9);close(m.realized,100,1e-9);close(m.equity,10172.15,1e-9);
  fill(a,-15,115,10);assert.equal(a.cost,0);
  const before={...a};assert.throws(()=>fill(a,-1,10,1));assert.deepEqual(before,a);
});
const bars=fxBars(read('../public/quant/fx.json')).filter(b=>b.date>='2023');
const baseRun=backtest(bars);
check('Signal chronology, lagged releases, fills, risk metrics and cost sensitivity',()=>{
  assert.ok(baseRun.trades.length>0);
  for(const tr of baseRun.trades){
    assert.ok(tr.fillDate>tr.decision&&Date.parse(tr.decision)-Date.parse(tr.available)>=14*86400000);
    assert.ok(tr.cash>=0&&tr.shares<=2000&&Math.abs(tr.quantity)<=600);
  }
  assert.ok(baseRun.fillRate<=1&&baseRun.fillRate>0);assert.ok(baseRun.gross>=baseRun.net);
  const costly=backtest(bars,{fee:10});assert.ok(costly.net<baseRun.net);
  close(baseRun.end.equity,10000+baseRun.end.realized+baseRun.end.unrealized-baseRun.end.fees,1e-8);
  const r=risk([-.1,-.01,0,.01,.2]);close(r.expectedShortfall,.1,1e-10);
});
check('Aggressive event fills respect observed opposite depth and execution delay',()=>{
  const events=eventBars(Array.from({length:50},(_,i)=>({seq:i+1,time:String(i).padStart(4,'0'),bid:99,ask:101,bidSize:5,askSize:1})));
  const res=backtest(events,{method:'Book imbalance',mode:'event',fee:0,slippage:0,limit:8});
  assert.equal(res.executed,8);assert.ok(res.trades.every(t=>t.quantity===1&&t.price===101&&t.decision<t.fillDate));
});
const scenarios=[0,2,5,10,25].map(fee=>{const run=backtest(bars,{fee});return {feeBps:fee,net:run.net,gross:run.gross,fills:run.trades.length,maxDrawdown:run.maxDD};});
let calendarError=0;
check('Calendar near-expiry residual, debit, tail bounds and QuantLib cross-check',()=>{
  for(const point of ref.calendar){
    const c=calendarPosition({...base,q:point.yield_},.25,point.spot);
    close(c.nearPremium,point.near,2e-5);close(c.farPremium,point.far,2e-5);close(c.farValue,point.mark,2e-5);
    close(c.pnl,point.pnl,.004);calendarError=Math.max(calendarError,Math.abs(c.pnl-point.pnl));
    assert.ok(c.pnl>=c.min-.001&&c.pnl<=c.max+.001);
    if(point.yield_>0)assert.equal(c.min,-Infinity);
    if(point.yield_<0)assert.equal(c.max,Infinity);
  }
  const empty=calendarPosition(base,.25,0);
  close(empty.pnl,empty.min,1e-8);
  assert.throws(()=>calendarPosition(base,0,100));assert.throws(()=>calendarPosition(base,.25,-1));
});
check('Surface masks preserve holes, remove adjacent faces and retain exact nodes',()=>{
  const full=surfaceData(.2,-.14),hole=surfaceData(.2,-.14,'Missing central quote');
  assert.equal(full.faces.length,30);assert.equal(hole.faces.length,26);
  assert.equal(hole.nodes[3][3],null);
  for(const {corners} of hole.faces)assert.ok(corners.every(([x,y])=>hole.nodes[y][x]!==null));
  for(let j=0;j<6;j++)for(let i=0;i<7;i++)if(i!==3||j!==3)assert.equal(hole.nodes[j][i],full.nodes[j][i]);
  const wing=surfaceData(.2,-.14,'Missing long-dated wing');
  assert.equal(wing.nodes.flat().filter(v=>v===null).length,4);
  assert.throws(()=>surfaceData(.2,-.14,'unknown'));
});
const evidence={tests,maxPriceError,maxCalendarPnlError:calendarError,calendarCases:ref.calendar.length,quantLibVersion:ref.version,reference:bsm(base).price,trees,mcRuns,scenarios};

const {matcher}=await import('../public/engine-api.js');
const {runExchange}=await import('../public/quant/exchange-run.mjs');
const wasm=readFileSync(new URL('../public/assets/matcher.wasm',import.meta.url));
const engine=await matcher(wasm), simulation=runExchange(engine);
check('Seeded C++/WASM exchange strategy ledger',()=>{
  assert.ok(simulation.trades.length>0);
  assert.ok(simulation.requests>=simulation.executions);
  assert.ok(simulation.trades.every(t=>t.event===t.decision+1 && t.sequence>0 && Number(t.resting)>0 && t.equity>0 && t.shares<=40 && t.cash>=0));
  assert.deepEqual(runExchange(engine),simulation);
  close(simulation.end.equity,10000+simulation.end.realized+simulation.end.unrealized-simulation.end.fees,1e-8);
});
const fx=read('../public/quant/fx.json'), gbp=read('../public/quant/gbp.json'), signals=read('../public/quant/signals.json');
const scored=fxBars(fx,signals).filter(b=>b.date>='2023');
const scoreRuns=[1,5,20].map(delay=>({delay,run:backtest(scored,{method:'Model score',delay})}));
check('Forecast strategy uses holdout scores for its actual execution delay',()=>{
  const positions=new Map(scored.map((row,i)=>[row.date,i]));
  for(const {delay,run} of scoreRuns){
    assert.ok(run.trades.length>10);
    for(const tr of run.trades){
      const i=positions.get(tr.decision);
      assert.equal(positions.get(tr.fillDate),i+delay);
      assert.equal(tr.signal,scored[i].forecast.scores[delay-1]);
      assert.ok(Date.parse(tr.decision)-Date.parse(tr.available)>=14*86400000);
      assert.equal(tr.target,tr.signal>0?2000:0);
    }
    close(run.end.equity,10000+run.end.realized+run.end.unrealized-run.end.fees,1e-8);
  }
});
const ofi=runExchange(engine,{method:'Order flow imbalance'});
check('Order flow imbalance uses changing prices and displayed quantities',()=>{
  const prior={bid:99,bidSize:9,ask:101,askSize:11};
  assert.equal(orderFlow({...prior,bidSize:20,askSize:8},prior),14);
  assert.equal(orderFlow({bid:100,bidSize:20,ask:102,askSize:8},prior),31);
  assert.ok(ofi.trades.length>0);assert.notDeepEqual(ofi.trades,simulation.trades);
  assert.deepEqual(ofi,runExchange(engine,{method:'Order flow imbalance'}));
});
const crossed=pairedFixes(fx,gbp);
const config={cash:10000,eurUnits:2000,gbpUnits:1200,calls:2,concentrationLimit:.35,lossLimit:.01};
const multi=portfolioRisk(crossed,config);
check('Aligned multi-currency shocks preserve dates, units and limit breaches',()=>{
  const fixture=pairedFixes([['2024-01-01',1],['2024-01-02',2],['2024-01-03',3]],[['2024-01-01',2],['2024-01-03',4]]);
  assert.deepEqual(fixture.map(r=>r.date),['2024-01-01','2024-01-03']);
  close(multi.scenario(0,-10,0,0),-config.gbpUnits*multi.last.gbp*.1,1e-8);
  close(multi.scenario(0,0,0,0),0,1e-8);assert.equal(multi.changes,crossed.length-1);
  const cash=portfolioRisk(crossed,{...config,eurUnits:0,gbpUnits:0,calls:0});
  assert.equal(cash.stats.expectedShortfall,0);assert.deepEqual(cash.flags,[false,false]);
  const tight=portfolioRisk(crossed,{...config,concentrationLimit:0,lossLimit:0});
  assert.deepEqual(tight.flags,[true,true]);
});
evidence.modelStrategy=scoreRuns.map(({delay,run})=>({delay,trades:run.trades.length,net:run.net,gross:run.gross,maxDrawdown:run.maxDD}));
evidence.flowStrategy={commands:ofi.commands,fills:ofi.trades.length,equity:ofi.end.equity};
evidence.pairedRisk={n:crossed.length,changes:multi.changes,value:multi.value,var95:multi.value*multi.stats.historicalVaR,expectedShortfall:multi.value*multi.stats.expectedShortfall,fxConcentration:multi.concentration};
if(process.argv.includes('--record')){
  evidence.exchangeRun={commands:simulation.commands,fills:simulation.trades.length,sharesFilled:simulation.executions,sharesRequested:simulation.requests,end:simulation.end};
  writeFileSync(new URL('../public/quant/verification.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
}
console.log(JSON.stringify(evidence,null,2));
