import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const native=execFileSync('build/runtime-trials',{encoding:'utf8'}).trim().split('\n').map(line=>{const [mode,rep,ms,fills]=line.split(',').map(Number);return {runtime:'native',mode,rep,ms,fills};});
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync('public/assets/trials.wasm'),{wasi_snapshot_preview1:new Proxy({},{get:()=>()=>{throw Error('Unexpected import')}})});
e._initialize();const runs=[...native];for(const mode of [1,2])for(let rep=-1;rep<5;rep++){
    const start=performance.now();let fills=0;for(let n=0;n<100;n++)fills+=e.trial(mode,n);
    const ms=performance.now()-start;if(rep>=0)runs.push({runtime:'wasm-node',mode,rep,ms,fills});
}
assert.equal(new Set(runs.map(r=>r.fills)).size,1);
assert.equal(e.trial(0,0),0);
writeFileSync('public/data/runtimes.json',JSON.stringify({commands:100000,host:process.platform+' '+process.arch,node:process.version,method:'Warm one 100,000-command run. Five measured runs per pairing. Generator, map, FIFO and events included. No serialization, worker messaging, network, durability or rendering.',runs},null,2)+'\n');

