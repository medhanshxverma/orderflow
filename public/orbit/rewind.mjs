import {createKernel} from './kernel.mjs';
// Input logs come from the running worker's own checkpoint. File imports use restoreKernel.
export async function replayUntil(engineFactory,state,step){
 if(!Number.isSafeInteger(step)||step<0||step>state.steps)throw Error('Outside recorded timeline');
 let k=await createKernel({engineFactory,config:state.initial}),at=0;
 const advance=n=>{if(n>at){k.step(n-at);at=n;}};
 for(const row of state.inputs){if(row.at>step)break;advance(row.at);if(row.type==='manual')k.manual(row.value);else if(row.type==='branch')k=await k.branch(row.value.id,row.value.overrides);else throw Error('Unknown recorded input');}
 advance(step);return k;
}
