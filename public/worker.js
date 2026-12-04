import {matcher} from './engine-api.js';

const bytes=fetch(new URL('./assets/matcher.wasm',import.meta.url)).then(response=>{
    if(!response.ok)throw Error('WASM download failed');
    return response.arrayBuffer();
});
async function fresh(){
    return {engine:await matcher(await bytes),tape:[],events:[],frame:{result:'ok',book:[],events:[]}};
}
let active;
function apply(session,commands){
    if(session.tape.length+commands.length>4096)throw Error('Snapshot exceeds the 4,096-command session limit.');
    for(const command of commands){
        const frame=session.engine.submit(command);
        if(session.events.length+frame.events.length>150000)throw Error('Event archive capacity reached. Start a new experiment.');
        session.tape.push(command);
        for(const event of frame.events){event.commandId=String(command[0]);session.events.push(event);}
        session.frame=frame;
    }
}
async function receive({request,mode,commands=[]}){
    try{
        if(!Array.isArray(commands)||!['submit','restore','inspect'].includes(mode))throw Error('Unknown matching request');
        if(mode==='inspect'){
            const view=await fresh();apply(view,commands);
            postMessage({request,frame:view.frame,lastSequence:view.events.at(-1)?.seq??0});return;
        }
        let firstEvent=0;
        if(mode==='restore'){
            const candidate=await fresh();
            apply(candidate,commands);
            active=candidate;
        }else{
            active??=await fresh();
            const checkpoint=active.tape.length;
            firstEvent=active.events.length;
            try{apply(active,commands);}
            catch(error){
                const prior=active.tape.slice(0,checkpoint);
                const recovered=await fresh();apply(recovered,prior);active=recovered;
                throw error;
            }
        }
        postMessage({request,frame:active.frame,events:active.events.slice(firstEvent),tapeLength:active.tape.length});
    }catch(error){postMessage({request,error:error.message});}
}
let queue=Promise.resolve();
onmessage=({data})=>{queue=queue.then(()=>receive(data));};
