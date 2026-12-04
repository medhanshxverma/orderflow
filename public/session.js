let worker, request=0;
const pending=new Map();
export let initialized=false;
export let state={book:[],events:[],result:'ok'},tape=[],history=[],branch=null;
export const px=p=>(p/10000).toFixed(2);
export function seeded(){
    const sizes=[[42,29,19],[36,27,18,12],[23,19,16,13,9],[18,14,12,9],[24,19,14],[36,26,19,14]];
    const prices=[999700,999800,999900,1000100,1000200,1000300];
    const rows=[];
    sizes.forEach((qs,i)=>qs.forEach(q=>{const n=rows.length+1;rows.push([n,0,1000+n,i<3?0:1,prices[i],q,0,0]);}));
    return rows;
}
function ask(mode,commands){
    if(!worker){
        worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>{const p=pending.get(data.request);if(!p)return;pending.delete(data.request);data.error?p.reject(Error(data.error)):p.resolve(data)};
        worker.onerror=()=>{for(const p of pending.values())p.reject(Error('Matching worker unavailable'));pending.clear();worker.terminate();worker=null;};
    }
    return new Promise((resolve,reject)=>{pending.set(++request,{resolve,reject});worker.postMessage({request,mode,commands})});
}
let serial=Promise.resolve();
function update(mode,source){
    const task=serial.then(async()=>{
        const commands=typeof source==='function'?source():source;
        const response=await ask(mode,commands);
        tape=mode==='restore'?commands.slice():tape.concat(commands);
        history=mode==='restore'?response.events:history.concat(response.events);
        state=response.frame;initialized=true;
        return state;
    });
    serial=task.catch(()=>{});return task;
}
export const restore=commands=>update('restore',commands);
export function submit(op,side,price,quantity,tif=0,peak=0,target=null){
    return update('submit',()=>{
        const usedCommands=new Set(tape.map(c=>String(c[0]))),usedOrders=new Set(tape.map(c=>String(c[2])));
        let command=tape.length+1,order=1000+command;
        while(usedCommands.has(String(command)))command++;
        while(usedOrders.has(String(order)))order++;
        return [[command,op,target??order,side,price,quantity,tif,peak]];
    });
}
export function fork(origin="Synthetic exchange session"){branch={origin,tape:tape.slice(),book:state.book.slice(),seq:history.at(-1)?.seq??0};}
export async function original(){if(branch){await restore(branch.tape);branch=null;}}
export function forgetBranch(){branch=null;}
export function depth(book=state.book){
    const result=[new Map(),new Map()];
    for(const o of book){
        const level=result[o.side].get(o.price)??[];level.push(o);result[o.side].set(o.price,level);
    }
    return result.map((m,s)=>Array.from(m,([price,orders])=>({price,orders:orders.sort((a,b)=>a.priority-b.priority),qty:orders.reduce((x,o)=>x+o.shown,0)})).sort((a,b)=>s?a.price-b.price:b.price-a.price));
}
export function stats(book=state.book){const [b,a]=depth(book);return {bid:b[0]?.price,ask:a[0]?.price,spread:b.length&&a.length?a[0].price-b[0].price:null,buy:b.reduce((s,x)=>s+x.qty,0),sell:a.reduce((s,x)=>s+x.qty,0)};}
export function snapshot(){return {version:1,instrument:'OFX',commands:tape,...(branch?{fork:{at:branch.tape.length,origin:branch.origin}}:{})};}
export function safeTape(value){
    if(value?.version!==1 || value.instrument!=='OFX'||!Array.isArray(value.commands)||value.commands.length>4096)throw Error('Invalid version or size');
    for(const c of value.commands)if(!Array.isArray(c)||c.length!==8||!c.every((n,i)=>i===0||i===2?(/^(0|[1-9][0-9]{0,18})$/.test(String(n))&&BigInt(n)<=9223372036854775807n&&(typeof n==='string'||Number.isSafeInteger(n))):Number.isInteger(n)&&Math.abs(n)<=2147483647))throw Error('Invalid command field');
    return value.commands;
}


export async function restoreSnapshot(value){
    const commands=safeTape(value);let savedBranch=null;
    if(value.fork!==undefined){
        const f=value.fork;
        if(!f||!Number.isInteger(f.at)||f.at<0||f.at>commands.length||typeof f.origin!=='string'||f.origin.length>300)throw Error('Invalid fork metadata');
        const original=commands.slice(0,f.at),view=await ask('inspect',original);
        savedBranch={origin:f.origin,tape:original,book:view.frame.book,seq:view.lastSequence};
    }
    await restore(commands);branch=savedBranch;
}
