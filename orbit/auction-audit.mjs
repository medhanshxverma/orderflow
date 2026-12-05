// Independent finite-domain oracle. Expand each small order into one-share tickets.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {clearing} from '../public/orbit/kernel-rules.mjs';
const prices=[900,1000,1100],refs=[900,950,1000,1050,1100];
const report={books:0,cases:0,zeroVolume:0,volumeTies:0,imbalanceDecisive:0,referenceDecisive:0,lowerPriceDecisive:0,partialCases:0,permutations:0};
function oracle(orders,reference){
 const tickets=orders.flatMap(o=>Array.from({length:o.remaining},()=>({id:o.id,p:o.price,s:o.side,a:o.arrival})));
 const levels=[];
 for(const p of prices){
  if(!tickets.some(x=>x.p===p))continue;
  const b=tickets.filter(x=>x.s==='buy'&&x.p>=p).sort((x,y)=>y.p-x.p||x.a-y.a);
  const s=tickets.filter(x=>x.s==='sell'&&x.p<=p).sort((x,y)=>x.p-y.p||x.a-y.a);
  levels.push({p,b,s,n:Math.min(b.length,s.length),imbalance:b.length-s.length});
 }
 const max=Math.max(...levels.map(l=>l.n)),volume=levels.filter(l=>l.n===max);
 if(max===0){report.zeroVolume++;return {p:null,n:0,pairs:[]};}
 const smallest=Math.min(...volume.map(l=>Math.abs(l.imbalance))),balanced=volume.filter(l=>Math.abs(l.imbalance)===smallest);
 const near=Math.min(...balanced.map(l=>Math.abs(l.p-reference))),closest=balanced.filter(l=>Math.abs(l.p-reference)===near);
 const winner=closest.reduce((a,b)=>a.p<b.p?a:b);
 report.volumeTies+=Number(volume.length>1);report.imbalanceDecisive+=Number(balanced.length<volume.length);
 report.referenceDecisive+=Number(closest.length<balanced.length);report.lowerPriceDecisive+=Number(closest.length>1);
 const pairs=Array.from({length:winner.n},(_,i)=>winner.b[i].id+'/'+winner.s[i].id);
 if(orders.some(o=>{const filled=pairs.flatMap(p=>p.split('/')).filter(id=>id===o.id).length;return filled>0&&filled<o.remaining;}))report.partialCases++;
 return {p:winner.p,n:winner.n,pairs};
}
for(let code=0;code<6**4;code++){
 let rest=code;const orders=Array.from({length:4},(_,i)=>{
  const digit=rest%6;rest=Math.floor(rest/6);
  return {id:'o'+i,participantId:'p'+i,side:i<2?'buy':'sell',arrival:i+1,price:prices[digit%3],remaining:1+Math.floor(digit/3)};
 });
 report.books++;
 for(const reference of refs){
  const expected=oracle(orders,reference);report.cases++;
  for(const variation of [orders,[...orders].reverse()]){
   const actual=clearing(variation,reference);
   assert.equal(actual.price,expected.p);assert.equal(actual.quantity,expected.n);
   const pairs=actual.fills.flatMap(f=>Array(f.quantity).fill(f.buy+'/'+f.sell));
   assert.deepEqual(pairs,expected.pairs);report.permutations++;
  }
 }
}
for(const name of ['zeroVolume','volumeTies','imbalanceDecisive','referenceDecisive','lowerPriceDecisive','partialCases'])assert.ok(report[name]>0);
if(process.argv.includes('--record'))writeFileSync(new URL('auction-audit.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
