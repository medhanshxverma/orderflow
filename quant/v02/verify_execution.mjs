import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fxSensitivity,queueSensitivity,queueTrial} from './execution.mjs';
const stored=JSON.parse(readFileSync(new URL('../../public/quant/execution-v02.json',import.meta.url)));
assert.deepEqual(fxSensitivity(),stored.fx);
assert.deepEqual(queueSensitivity(),stored.queues);
assert.deepEqual(queueTrial(111,12,2),queueTrial(111,12,2));
for(const ahead of [0,12,36]){
 const group=stored.queues.filter(r=>r.ahead===ahead).sort((a,b)=>a.delay-b.delay);
 assert.ok(group[0].shareFillRate>=group[1].shareFillRate&&group[1].shareFillRate>=group[2].shareFillRate);
}
console.log('Reproduced all 36 FX periods/configurations and 576 paired WASM passive-queue trials.');
