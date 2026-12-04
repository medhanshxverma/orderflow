// Read the exact binary fixture used by the native end-to-end replay study.
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
const [path,wasm,cyclesText] = process.argv.slice(2);
const cycles = Number(cyclesText);
if (!Number.isSafeInteger(cycles) || cycles < 1 || cycles > 100) throw Error('expected 1 to 100 cycles');
const fixture=readFileSync(path);
assert.deepEqual(fixture.subarray(0,8),Buffer.from([79,70,80,69,82,70,1,40]));
assert.equal(fixture.length,40008);
const commands=[];
for (let offset=8;offset<fixture.length;offset+=40) {
  commands.push([fixture.readBigInt64LE(offset),fixture.readInt32LE(offset+8),fixture.readBigInt64LE(offset+12),
    ...[20,24,28,32,36].map(i=>fixture.readInt32LE(offset+i))]);
}
const mod=await WebAssembly.compile(readFileSync(wasm));
const wasi={};for(const {name,module} of WebAssembly.Module.imports(mod)){
  if(module!=='wasi_snapshot_preview1') throw Error('Unexpected host module');
  wasi[name]=()=>{throw Error('Unexpected WASI call');};
}
const {exports:e}=await WebAssembly.instantiate(mod,{wasi_snapshot_preview1:wasi});
e._initialize();
function trial(){
  e.reset();let bytes=0;
  for(const c of commands){e.submit(...c);bytes+=e.size();}
  return bytes;
}
const warmBytes=trial();
const start=performance.now();
let bytes=0;for(let k=0;k<cycles;k++)bytes+=trial();
const seconds=(performance.now()-start)/1000;
assert.equal(bytes,cycles*warmBytes);
console.log(JSON.stringify({seconds,commandsPerSecond:1000*cycles/seconds,wireBytes:bytes,
  rssPeakBytes:process.resourceUsage().maxRSS*1024}));
