import {matcher} from '../engine-api.js';
import {createKernel,restoreKernel} from './kernel.mjs';
let bytes,kernel,queue=Promise.resolve();
async function engineFactory(){bytes??=fetch(new URL('../assets/matcher.wasm',import.meta.url)).then(r=>{if(!r.ok)throw Error('Matcher download failed');return r.arrayBuffer();});return matcher(await bytes);}
async function handle({id,op,args={}}){
 try{
  let result;
  if(op==='init'){const candidate=await createKernel({engineFactory,config:args.config??{}});if(args.steps)candidate.step(args.steps);kernel=candidate;result=kernel.view();}
  else if(!kernel)throw Error('Open a simulation first.');
  else if(op==='ledger'){const s=kernel.snapshot().state;result={events:s.events};}
  else if(op==='snapshot')result=kernel.snapshot();
  else if(op==='restore'){kernel=await restoreKernel({engineFactory,snapshot:args.snapshot});result=kernel.view();}
  else if(op==='branch'){kernel=await kernel.branch(args.name,args.overrides??{});result=kernel.view();}
  else if(op==='manual')result=kernel.manual(args);
  else if(op==='step'){if(!Number.isInteger(args.count)||args.count<1||args.count>1000)throw Error('Choose 1–1000 scheduler steps.');result=kernel.step(args.count);}
  else throw Error('Unknown simulation operation.');
  self.postMessage({id,result});
 }catch(error){self.postMessage({id,error:error.message});}
}
self.onmessage=({data})=>{queue=queue.then(()=>handle(data));};
