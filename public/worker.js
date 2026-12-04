import {matcher} from './engine-api.js';
const engine=fetch(new URL('./assets/matcher.wasm',import.meta.url)).then(r=>{if(!r.ok)throw Error('WASM download failed');return r.arrayBuffer()}).then(matcher);
let tape=[], events=[], frame={result:'ok',book:[],events:[]};
function apply(e,c){
    if(tape.length>=4096)throw Error('Session limit reached. Start a new experiment.');
    const next=e.submit(c);
    if(events.length+next.events.length>150000)throw Error('Event archive capacity reached. Reset the experiment.');
    tape.push(c); events.push(...next.events); frame=next;
}
onmessage=async ({data:{request,mode,commands=[]}})=>{
    try{
        const e=await engine;
        if(mode==='restore'){
            if(commands.length>4096)throw Error('Snapshot exceeds command limit');
            e.reset();tape=[];events=[];frame={result:'ok',book:[],events:[]};
        }
        for(const c of commands)apply(e,c);
        postMessage({request,frame,events:mode==='restore'?events:frame.events,tapeLength:tape.length});
    }catch(err){postMessage({request,error:err.message});}
};

