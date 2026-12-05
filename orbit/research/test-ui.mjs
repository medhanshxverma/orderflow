// DOM integration in Node. Browser rendering/worker transport are checked in the release browser suite.
import {parseHTML} from 'linkedom'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {renderResearch} from '../../public/orbit/research.mjs'
import {runResearch} from '../../public/orbit/research-run.mjs'
import {matcher} from '../../public/engine-api.js'
const {window,document}=parseHTML('<html><head></head><body><main></main></body></html>')
globalThis.document=document;globalThis.MutationObserver=window.MutationObserver
const proto=Object.getPrototypeOf(document.createElement('select')),old=Object.getOwnPropertyDescriptor(proto,'value')
const selections=new WeakMap()
if(!old.set)Object.defineProperty(proto,'value',{get(){return selections.get(this)??old.get.call(this)},set(v){selections.set(this,String(v))}})
globalThis.fetch=async path=>({ok:true,json:async()=>JSON.parse(await fs.readFile(path))})
const bytes=await fs.readFile(new URL('../../public/assets/matcher.wasm',import.meta.url))
let completed
class WorkerHarness{
  terminate(){}
  postMessage(data){completed=runResearch(data,()=>matcher(bytes),progress=>this.onmessage({data:{progress}}))
    .then(result=>this.onmessage({data:{result}})).catch(error=>this.onmessage({data:{error:error.message}}))}
}
globalThis.Worker=WorkerHarness
const root=document.querySelector('main'),button=name=>[...root.querySelectorAll('button')].find(b=>b.textContent===name),api={saveEvidence:()=> 'entry'}
function choose(label,value){
  const l=[...root.querySelectorAll('label')].find(l=>l.firstChild?.textContent===label);assert.ok(l,label)
  const s=l.querySelector('select');s.value=value;s.onchange()
}
for(const route of ['parallel','matrix','arena','workbench','observatory']){
  const clean=await renderResearch(root,route,api)
  assert.ok(root.querySelector('h2'),route+' content failed: '+root.textContent)
  if(route==='matrix'){
    choose('Rows','extraNoise');choose('Columns','router');choose('Paired seeds','1')
    button('Run full sweep').click();await completed
    assert.equal(root.querySelectorAll('.r-matrix button').length,9)
    assert.match(root.textContent,/Additional noise agents/)
    root.querySelectorAll('.r-matrix button')[6].click();assert.match(root.textContent,/Additional noise agents = 4/)
  }
  if(route==='parallel'||route==='arena'){choose('Paired seeds','1');button(route==='parallel'?'Run paired branches':'Run five policies').click();await completed;assert.match(root.textContent,/Fresh worker result/)}
  if(route==='workbench'){button('Add node').click();button('Validate').click();assert.match(root.textContent,/9 stages/);button('Run graph').click();await completed;assert.match(root.textContent,/Fresh worker result/)}
  if(route==='observatory'){choose('Environment','archive');assert.match(root.textContent,/Historical Nasdaq recordings/);choose('Environment','local');assert.ok(root.querySelector('input[type=file]'))}
  clean()
}
console.log('PASS: five route mounts, graph edit/validation/execution, custom matrix, paired comparison, parent rerun and local import selector in Node DOM.')
