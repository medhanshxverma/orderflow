// Headless C++/WASM simulation. Run from any working directory.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {matcher} from '../public/engine-api.js';
import {createKernel,restoreKernel} from '../public/orbit/kernel.mjs';
import {canonical} from '../public/orbit/kernel-rules.mjs';
const bytes=readFileSync(new URL('../public/assets/matcher.wasm',import.meta.url));
export const engineFactory=()=>matcher(bytes);
export const logicalSha=state=>createHash('sha256').update(canonical(state)).digest('hex');
function read(path,limit){
 const bytes=readFileSync(path);if(bytes.length>limit)throw Error('Input exceeds published size bound');return JSON.parse(bytes);
}
async function main(args){
 const opts={};
 for(let i=0;i<args.length;i+=2){
  const k=args[i],value=args[i+1];if(!value||!['--config','--restore','--steps','--snapshot','--events','--manual','--branch'].includes(k)||Object.hasOwn(opts,k))throw Error('Unknown or incomplete option: '+k);
  opts[k]=value;
 }
 if(opts['--config']&&opts['--restore'])throw Error('Choose a configuration or checkpoint');
 const initial=opts['--restore']?await restoreKernel({engineFactory,snapshot:read(opts['--restore'],24_000_000)}):await createKernel({engineFactory,config:opts['--config']?read(opts['--config'],16_384):{}});
 const k=opts['--branch']?await initial.branch(opts['--branch']):initial;
 if(opts['--manual'])k.manual(read(opts['--manual'],4096));
 const v=k.step(Number(opts['--steps']??10000)),snap=k.snapshot();
 if(opts['--snapshot'])writeFileSync(opts['--snapshot'],JSON.stringify(snap)+'\n');
 if(opts['--events'])writeFileSync(opts['--events'],snap.state.events.map(e=>JSON.stringify(e)).join('\n')+'\n');
 console.log(JSON.stringify({version:1,seed:v.seed,config:v.config,session:v.sessionId,branch:v.branchId,phase:v.phase,done:v.done,
  schedulerSteps:v.steps,simulationTimeMs:v.time,eventCount:v.eventCount,logicalSHA256:logicalSha(snap.state),metrics:v.metrics,ledger:k.audit()},null,2));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main(process.argv.slice(2));
