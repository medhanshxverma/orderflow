// Independent synthetic counterfactuals on a shared replay tape. No browser or broker.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {matcher} from '../public/engine-api.js';
const root=new URL('../',import.meta.url);
const raw=readFileSync(new URL('public/data/history.json',root));
const tape=JSON.parse(raw);
assert.equal(tape.synthetic,true);
const binary=readFileSync(new URL('public/assets/matcher.wasm',root));
const engine=await matcher(binary);
const rows=[];
for(const f of tape.frames) for(const side of [0,1]) for(const size of [25,100,250,500,1000,2000]){
  engine.reset();
  let id=0;
  for(const [makerSide,levels] of [f.bids,f.asks].entries()) for(const [price,qty] of levels){
    ++id;
    assert.equal(engine.submit([id,0,id,makerSide,price,qty,0,0]).result,'ok');
  }
  ++id;
  const answer=engine.submit([id,1,id,side,0,size,0,0]);
  assert.equal(answer.result,'ok');
  const fills=answer.events.filter(e=>e.kind==='trade');
  const opposing=side?f.bids:f.asks;
  let remaining=size, expected=[];
  for(const [p,q] of opposing) {
    if(!remaining)break;
    const filled=Math.min(remaining,q);
    expected.push([p,filled]);remaining-=filled;
  }
  assert.deepEqual(fills.map(e=>[e.price,e.qty]),expected);
  const filled=size-remaining;
  assert.equal(answer.events.find(e=>e.kind==='expired')?.qty??0,remaining);
  const value=fills.reduce((total,e)=>total+e.qty*e.price,0);
  const first=opposing[0][0];
  const signed=side?-1:1;
  const mid=(f.bids[0][0]+f.asks[0][0])/2;
  rows.push({frame:f.index,side:side?'sell':'buy',size,filled,residual:remaining,
    levelsConsumed:fills.length,slippageFromTouchBp:(value/filled-first)/first*10000*signed,
    arrivalMidCostBp:(value/filled-mid)/mid*10000*signed,
    depthCostUsd:(value-filled*first)*signed/tape.priceScale});
}
function median(arr){const s=arr.toSorted((a,b)=>a-b),n=s.length;return n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2;}
const groups=[];
for(const side of ['buy','sell'])for(const size of [25,100,250,500,1000,2000]){
  const subset=rows.filter(r=>r.side===side && r.size===size);
  groups.push({side,size,frames:subset.length,fullFills:subset.filter(r=>r.filled===size).length,
    medianFillPct:median(subset.map(r=>100*r.filled/size)),
    medianTouchSlippageBp:median(subset.map(r=>r.slippageFromTouchBp)),
    medianMidCostBp:median(subset.map(r=>r.arrivalMidCostBp)),medianLevels:median(subset.map(r=>r.levelsConsumed)),
    totalFilled:subset.reduce((v,r)=>v+r.filled,0),totalRequested:size*subset.length});
}
const hash=d=>createHash('sha256').update(d).digest('hex');
const value={dataset:'OrderFlow synthetic teaching fixture v1',tapeSha256:hash(raw),wasmSha256:hash(binary),
  checkedAgainst:'Independent integer aggregate sweep compared trade prices, sizes and expired residual for every branch',
  experiments:rows.length,groups,rows};
if(!process.argv[2])throw Error('Supply an output path');
writeFileSync(process.argv[2],JSON.stringify(value)+'\n');
console.log(rows.length+' hypothetical sweeps matched independent calculations');
