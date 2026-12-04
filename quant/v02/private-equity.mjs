// Run against a user-held LOBSTER tape. Individual quotes and monetary outcomes stay local.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {eventBars,backtest} from '../../public/quant/portfolio.mjs';
const repo=fileURLToPath(new URL('../../',import.meta.url));
const [source,dest]=process.argv.slice(2);
if(!source||!dest)throw Error('Expected private quote input and private result output');
for(const f of [source,dest]){
 const rel=relative(repo,resolve(f));
 if(!rel.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&!isAbsolute(rel))throw Error('Choose an external private path');
}
const bars=eventBars(JSON.parse(readFileSync(source,'utf8')));
const rows=[];
for(const method of ['Book imbalance','Order flow imbalance'])for(const capacity of [1,5])for(const delay of [1,5])for(const fee of [0,2,10]){
 const run=backtest(bars,{method,mode:'event',capacity,lookback:12,delay,limit:10,fee,slippage:1});
 assert.ok(run.trades.every(t=>Math.abs(t.quantity)<=capacity&&t.cash>=0&&t.shares<=10));
 assert.ok(Math.abs(run.end.equity-(10000+run.end.realized+run.end.unrealized-run.end.fees))<1e-7);
 rows.push({method,capacity,delay,fee,fills:run.trades.length,filled:run.executed,requested:run.requested,net:run.net,gross:run.gross,end:run.end});
}
writeFileSync(dest,JSON.stringify(rows,null,2)+'\n',{mode:0o600});
console.log('Checked '+rows.length+' private equity execution configurations on '+bars.length+' supplied top-of-book observations.');
