// Exercise the worker itself, supplying only browser-style messaging and the public WASM bytes.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
globalThis.fetch=async url=>({ok:true,arrayBuffer:async()=>await readFile(url)});
globalThis.onmessage=null;let reply;
globalThis.postMessage=data=>reply(data);
await import('../public/worker.js');
let request=0;
function send(mode,commands){return new Promise(resolve=>{reply=resolve;globalThis.onmessage({data:{request:++request,mode,commands}});});}
const seed=[1,0,'9007199254740993',1,1000100,20,0,0];
const state=await send('restore',[seed]);assert.equal(state.frame.book[0].shown,20);
const bad=[2,0,'99999999999999999999999',0,0,1,0,0];
assert.ok((await send('restore',[bad])).error);
assert.ok((await send('submit',[[2,1,2,0,0,4,0,0],bad])).error);
const next=await send('submit',[[2,1,2,0,0,3,0,0]]);assert.equal(next.frame.book[0].shown,17);assert.equal(next.tapeLength,2);
console.log('Invalid restore and failed multi-command submission preserved the original worker session.');

const base=await send('inspect',[seed]);assert.equal(base.frame.book[0].shown,20);
const afterInspect=await send('submit',[[3,1,3,0,0,3,0,0]]);assert.equal(afterInspect.frame.book[0].shown,14);
const batch=await send('submit',[[4,1,4,0,0,1,0,0],[5,1,5,0,0,1,0,0]]);
assert.deepEqual(batch.events.map(e=>e.commandId),['4','4','5','5']);
assert.equal((await send('submit',[])).events.length,0);
console.log('Successful batches return all and only newly emitted events, including an empty batch.');
