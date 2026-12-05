let worker,opening,preview,record,counter=0,clock,busy=false,epoch=0;
const pending=new Map(),listeners=new Set();
export const context={participant:'',venue:'OFX',event:'',order:'',zoom:1,pan:0};
export const active=()=>record;
export async function recording(){return preview??=fetch(new URL('../data/orbit-preview.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Recorded session unavailable');return r.json();});}
function send(op,args={}){
 if(!worker){
  worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
  worker.onmessage=({data:{id,result,error}})=>{const pair=pending.get(id);if(!pair)return;pending.delete(id);error?pair.reject(Error(error)):pair.resolve(result);};
  worker.onerror=()=>{for(const p of pending.values())p.reject(Error('Simulation worker failed'));pending.clear();worker?.terminate();worker=null;opening=null;};
 }
 return new Promise((resolve,reject)=>{const id=++counter;pending.set(id,{resolve,reject});worker.postMessage({id,op,args});});
}
function update(v){record=v;for(const f of listeners)f(v);return v;}
export function subscribe(f){listeners.add(f);return ()=>listeners.delete(f);}
export async function open(){
 if(!opening)opening=(async()=>{const p=await recording();return update(await send('init',{config:p.config,steps:p.steps}));})().catch(e=>{opening=null;throw e;});
 await opening;return record;
}
export async function execute(op,args={}){
 await open();if(['snapshot','ledger','experiment'].includes(op))return send(op,args);
 return update(await send(op,args));
}
export function stop(){epoch++;clearTimeout(clock);clock=null;busy=false;}
export function playing(){return busy;}
export function play(delay,onError){
 stop();const run=epoch;busy=true;
 async function frame(){try{if(run!==epoch)return;const v=await execute('step',{count:4});if(run!==epoch)return;if(v.done){stop();update(v);return;}clock=setTimeout(frame,delay);}catch(e){if(run===epoch){stop();onError(e);}}}
 frame();
}

document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing()){stop();if(record)update(record);}});
