import {performance} from 'node:perf_hooks';
import {cpus,platform,arch} from 'node:os';
import {writeFileSync} from 'node:fs';
import {createKernel,restoreKernel} from '../public/orbit/kernel.mjs';
import {engineFactory,logicalSha} from './headless.mjs';
const sizes=[1,32,256],trials=[];
for(let rep=-1;rep<5;rep++){
 const order=rep%2===0?sizes:[...sizes].reverse();
 for(const batch of order){
  const k=await createKernel({engineFactory}),start=performance.now();
  let v;do{v=k.step(batch);}while(!v.done);
  const runMs=performance.now()-start,hashStart=performance.now(),cp=k.snapshot();
  const snapshotMs=performance.now()-hashStart,restoreStart=performance.now();
  const restored=await restoreKernel({engineFactory,snapshot:cp});
  const restoreMs=performance.now()-restoreStart,digest=logicalSha(cp.state);
  if(restored.snapshot().digest!==cp.digest)throw Error('Checkpoint replay mismatch');
  if(rep>=0)trials.push({repetition:rep+1,batch,tasks:v.steps,events:v.eventCount,runMs,snapshotMs,restoreMs,logicalSha256:digest});
 }
}
const stats=values=>{const sorted=[...values].sort((a,b)=>a-b);return {min:sorted[0],median:sorted[2],max:sorted.at(-1)};};
const summaries=sizes.map(batch=>{const group=trials.filter(r=>r.batch===batch);
 return {batch,milliseconds:stats(group.map(x=>x.runMs)),schedulerTasksPerSecond:stats(group.map(x=>x.tasks*1000/x.runMs)),
  snapshotMs:stats(group.map(x=>x.snapshotMs)),restoreMs:stats(group.map(x=>x.restoreMs))};});
if(new Set(trials.map(t=>t.logicalSha256)).size!==1)throw Error('Batch size changed simulation outcome');
const report={version:1,platform:platform(),architecture:arch(),cpu:cpus()[0].model,node:process.version,seed:1579,
 method:'One full warm-up per batch size; 5 measured repetitions each; reverse order on alternate repetitions. Start after engine creation; each step includes structured cloning its browser view. Restore includes fresh WASM instantiation, native command replay and complete state comparison. No DOM, network, disk persistence or rendering in timed runs.',trials,summaries};
if(process.argv.includes('--record'))writeFileSync(new URL('kernel-benchmark.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(summaries,null,2));
