import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {createKernel} from '../../public/orbit/kernel.mjs'
import {matcher} from '../../public/engine-api.js'
import {runResearch} from '../../public/orbit/research-run.mjs'
import {SEEDS} from '../../public/orbit/research-metrics.mjs'
const load=async name=>JSON.parse(await fs.readFile(new URL('../../public/data/orbit-research-'+name+'.json',import.meta.url)))
const bytes=await fs.readFile(new URL('../../public/assets/matcher.wasm',import.meta.url)),factory=()=>matcher(bytes)
const run=r=>runResearch(r,factory)
let total=0
for(const name of ['arena','arenaThin','matrix','parallel','realism','workbench']){
  const data=await load(name)
  for(const r of data.rows){
    total++
    assert.equal(r.filled+r.residual,r.quantity);assert.ok(r.filled>=0&&r.residual>=0);assert.equal(r.completion,r.filled/r.quantity)
    assert.equal(Object.values(r.venueAllocation).reduce((n,v)=>n+v,0),r.filled)
    assert.equal(r.shortfall,r.notional+r.fees+r.residual*r.terminalPrice-r.quantity*r.arrivalPrice)
    if(r.unfilledShareMs!==undefined){assert.ok(r.averageExposedShares>=0&&r.averageExposedShares<=r.quantity);assert.ok(Math.abs(r.unfilledShareMs-r.averageExposedShares*(r.deadline-r.arrivalTime))<1e-8)}
    if(r.children){
      const fills=r.children.filter(x=>x.type==='trade')
      assert.equal(fills.reduce((s,t)=>s+t.qty,0),r.filled)
      assert.equal(fills.reduce((s,t)=>s+t.qty*t.price,0),r.notional)
      assert.equal(fills.reduce((s,t)=>s+t.fee,0),r.fees)
    }
    for(const d of r.decisions??[])assert.ok(d.observedTime<=d.time)
  }
}
assert.equal(total,177)
const live=await createKernel({engineFactory:factory,config:{seed:173,parentQuantity:40}});live.step(25)
const before=live.snapshot(), paired=await run({kind:'parallel',intervention:'latency',checkpointData:before})
assert.deepEqual(live.snapshot(),before);assert.deepEqual(paired.seeds,[173]);assert.equal(paired.rows[0].checkpointDigest,before.digest)
assert.equal(paired.rows[0].originConfig.latency,2);assert.equal(paired.rows[1].checkpointTime,paired.rows[0].checkpointTime)
assert.equal(paired.rows[1].ancestry.at(-1).overrides.latency,12)
const rerun=await run({kind:'arena',seeds:[SEEDS[0]],liquidity:16,quantity:40})
assert.deepEqual(rerun.rows,(await load('arena')).rows.filter(r=>r.seed===SEEDS[0]))
const custom=await run({kind:'matrix',axes:['extraNoise','router'],seeds:[19],cell:{extraNoise:2,router:'fee'}})
assert.equal(custom.rows[0].extraNoise,2);assert.equal(custom.rows[0].router,'fee')
await assert.rejects(()=>run({kind:'matrix',axes:['router','router'],seeds:[19]}))
const bad=structuredClone(before);bad.digest='changed';await assert.rejects(()=>run({kind:'parallel',checkpointData:bad}))
console.log('PASS: '+total+' recorded runs reconcile; independent live checkpoint branch, exact single-seed replay, custom axes, bad checkpoint and graph decision timing.')
