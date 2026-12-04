import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {matcher} from '../../public/engine-api.js';
import {fxBars,backtest,account,fill,mark} from '../../public/quant/portfolio.mjs';

const publicDir=new URL('../../public/',import.meta.url);
const read=p=>JSON.parse(readFileSync(new URL(p,publicDir),'utf8'));
const engine=await matcher(readFileSync(new URL('assets/matcher.wasm',publicDir)));
const bars=fxBars(read('quant/fx.json'),read('quant/signals.json'));

export function fxSensitivity(){
  const rows=[];
  for(const year of ['2023','2024']){
    const period=bars.filter(b=>b.date.startsWith(year));
    for(const delay of [1,5])for(const capacity of [100,600,2000])for(const fee of [0,2,10]){
      const r=backtest(period,{method:'Model score',capacity,delay,fee});
      const {end}=r;
      assert.ok(Math.abs(end.equity-(10000+end.realized+end.unrealized-end.fees))<0.00001);
      rows.push({year,delay,capacity,fee,fills:r.trades.length,requested:r.requested,executed:r.executed,fillRate:r.fillRate,
        gross:r.gross,net:r.net,drawdown:r.maxDD,finalEquity:end.equity,feesPaid:end.fees});
    }
  }
  return rows;
}
export function queueTrial(seed,ahead,delay){
  let state=seed+1,cmd=0,id=0,own=0,filled=0,fills=0;
  function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  // Generate external arrivals before matching so different scenarios share a tape.
  const flow=Array.from({length:8},()=>({bid:1+Math.floor(random()*4),sell:1+Math.floor(random()*9)}));
  const ledger=account();
  engine.reset();
  function send(op,side,p,q,ref=++id){
    const result=engine.submit([++cmd,op,ref,side,p,q,op===1?1:0,0]);assert.equal(result.result,'ok');
    for(const ev of result.events){
      if(ev.kind==='trade'&&String(ev.other)===String(own)&&own>0){
        fill(ledger,ev.qty,ev.price/10000,2);filled+=ev.qty;fills++;
      }
    }
    return result;
  }
  if(ahead)send(0,0,999900,ahead);
  send(0,1,1000100,20);
  let frame;
  for(let step=0;step<flow.length;step++){
    if(step===delay){own=++id;send(0,0,999900,24,own);}
    send(0,0,999900,flow[step].bid);
    frame=send(1,1,0,flow[step].sell);
  }
  const remaining=frame.book.find(b=>String(b.id)===String(own))?.remaining??0;
  assert.equal(filled+remaining,24);
  if(remaining)send(2,0,0,0,own);
  const end=mark(ledger,100);
  assert.equal(end.shares,filled);
  return {filled,fills,equity:end.equity,fees:end.fees};
}
export function queueSensitivity(){
  const rows=[];
  for(const ahead of [0,12,36])for(const delay of [0,2,5]){
    const trials=Array.from({length:64},(_,s)=>queueTrial(1579+s,ahead,delay));
    const requested=24*trials.length,executed=trials.reduce((n,t)=>n+t.filled,0);
    rows.push({ahead,delay,trials:trials.length,requested,executed,shareFillRate:executed/requested,
      full:trials.filter(t=>t.filled===24).length,partial:trials.filter(t=>t.filled>0&&t.filled<24).length,
      unfilled:trials.filter(t=>!t.filled).length,fees:trials.reduce((n,t)=>n+t.fees,0)});
  }
  return rows;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const result={fx:fxSensitivity(),queues:queueSensitivity(),seedStart:1579,seedCount:64};
  writeFileSync(new URL('quant/execution-v02.json',publicDir),JSON.stringify(result,null,2)+'\n');
  console.log(result.fx.length,'FX configurations;',result.queues.length*64,'synthetic queue trials');
}
