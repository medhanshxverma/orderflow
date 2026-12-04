// Process user-supplied top-of-book events locally, with explicitly modeled fills.
import {readFileSync} from 'node:fs';
import {backtest,eventBars} from '../public/quant/portfolio.mjs';
const [path,method='Book imbalance']=process.argv.slice(2);
if(!path)throw Error('Usage: node quant/event_strategy.mjs private-events.json [strategy]');
const bytes=readFileSync(path);
if(bytes.length>16_000_000)throw Error('Use at most 16 MB per experiment');
const input=JSON.parse(bytes.toString('utf8'));
if(!Array.isArray(input)||input.length>50000)throw Error('Expected at most 50,000 top-of-book observations');
const run=backtest(eventBars(input),{method,mode:'event',limit:10,fee:2,slippage:1,delay:1,lookback:12,capacity:5});
console.log(JSON.stringify({source:'User-provided quotes',method,events:input.length,delayEvents:1,trades:run.trades.length,net:run.net,maxDrawdown:run.maxDD,fillRate:run.fillRate,end:run.end},null,2));
