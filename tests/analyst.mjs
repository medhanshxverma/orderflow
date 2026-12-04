import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {explain,topics} from '../public/analyst.js';
const accessed=[];globalThis.fetch=async url=>{accessed.push(url.pathname);return {ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))};};
for(const key of Object.keys(topics)){const a=await explain(key);assert.ok(a.text.length>30 && a.source && a.url);}
for(const key of ['submit','__proto__','constructor','set_limit'])await assert.rejects(explain(key),/Unknown/);
assert.ok(accessed.every(p=>/public\/(?:data|quant)\/[\w-]+\.json$/.test(p)));
console.log('Six evidence adapters returned cited answers. Unknown or mutating requests rejected.');

