import {replayUntil} from './rewind.mjs';
import {matcher} from '../engine-api.js';
import {createKernel,restoreKernel} from './kernel.mjs';
let bytes,kernel,anchor,queue=Promise.resolve();
async function engineFactory(){bytes??=fetch(new URL('../assets/matcher.wasm',import.meta.url)).then(r=>{if(!r.ok)throw Error('Matcher download failed');return r.arrayBuffer();});return matcher(await bytes);}
async function handle({id,op,args={}}){
 try{
  let result;
  if(op==='init'){const candidate=await createKernel({engineFactory,config:args.config??{}});if(args.steps){if(!Number.isSafeInteger(args.steps)||args.steps<0||args.steps>1000)throw Error('Invalid opening step');candidate.step(args.steps);}kernel=candidate;result=kernel.view();}
  else if(!kernel)throw Error('Open a simulation first.');
  else if(op==='experiment'){if(!Number.isSafeInteger(args.steps)||args.steps<1||args.steps>400)throw Error('Invalid experiment bound');const isolated=await createKernel({engineFactory,config:args.config});const v=isolated.step(args.steps);result={steps:v.steps,metrics:v.metrics,digest:isolated.snapshot().digest};}
  else if(op==='ledger'){result=kernel.ledger();}
  else if(op==='seek'){if(!anchor||kernel.view().steps>anchor.steps)anchor=kernel.snapshot().state;kernel=await replayUntil(engineFactory,anchor,args.step);result=kernel.view();}
  else if(op==='snapshot')result=kernel.snapshot();
  else if(op==='restore'){kernel=await restoreKernel({engineFactory,snapshot:args.snapshot});result=kernel.view();}
  else if(op==='branch'){kernel=await kernel.branch(args.name,args.overrides??{});result=kernel.view();}
  else if(op==='manual')result=kernel.manual(args);
  else if(op==='step'){if(!Number.isInteger(args.count)||args.count<1||args.count>1000)throw Error('Choose 1–1000 scheduler steps.');if(anchor&&kernel.view().steps<anchor.steps){const target=kernel.view().steps+args.count;kernel=await replayUntil(engineFactory,anchor,Math.min(anchor.steps,target));result=target>anchor.steps?kernel.step(target-anchor.steps):kernel.view();}else result=kernel.step(args.count);}
  else throw Error('Unknown simulation operation.');
  if(['init','branch','manual','restore'].includes(op))anchor=null;
  self.postMessage({id,result});
 }catch(error){if(kernel?.failed){try{kernel=await kernel.recover();}catch{kernel=null;}}self.postMessage({id,error:error.message});}
}
self.onmessage=({data})=>{queue=queue.then(()=>handle(data));};
