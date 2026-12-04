import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {matcher} from '../public/engine-api.js';
const wasm=await matcher(readFileSync('public/assets/matcher.wasm'));
const cmds=[[1,0,'9007199254740993',1,10000,80,0,10],[2,0,2,1,10000,20,0,0],[3,1,3,0,0,32,2,0],[4,3,2,1,10100,5,0,0],[5,2,2,0,0,0,0,0]];
let seed=76543;function roll(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
for(let n=6;n<=500;n++){const op=roll(4);cmds.push([n,op,op<2?n:roll(n)+1,roll(2),op===1?0:10000+roll(7)*100,1+roll(60),op<2?roll(4):0,0]);}
const input=cmds.map(c=>c.join(' ')).join('\n');
const cli=spawnSync('./build/orderflow',[],{input,encoding:'utf8',maxBuffer:32e6});assert.equal(cli.status,0);
const frames=cli.stdout.trim().split('\n').map(JSON.parse);
const outputs=cmds.map(c=>wasm.submit(c));assert.deepEqual(outputs,frames);
wasm.reset();assert.deepEqual(cmds.map(c=>wasm.submit(c)),frames);
console.log('500 native/WASM command frames identical, including 64-bit ID and replay.');

