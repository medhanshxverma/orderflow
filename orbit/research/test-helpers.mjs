import assert from 'node:assert/strict'
import {validateGraph,evaluateGraph,DEFAULT_GRAPH,makeNode} from '../../public/orbit/research-graph.mjs'
import {inspectFeed} from '../../public/orbit/research-feed.mjs'
import {quoteProperties,describe,costs,differences} from '../../public/orbit/research-metrics.mjs'
const clone=()=>structuredClone(DEFAULT_GRAPH),obs={bid:10,ask:11,bidSize:9,askSize:1,inventory:5}
assert.deepEqual(validateGraph(clone()),clone())
assert.deepEqual(evaluateGraph(clone(),obs),{side:'buy',quantity:3,signal:.8,threshold:.18,reason:'IOC intent'})
assert.equal(evaluateGraph(clone(),{...obs,inventory:160}).quantity,0)
assert.equal(evaluateGraph(clone(),{...obs,ask:9}).side,null)
const gain=clone();gain.nodes.push(makeNode('gain','n9'));gain.edges.splice(1,1,['n2','n9'],['n9','n3'])
gain.nodes.at(-1).params.factor=-1
assert.equal(evaluateGraph(gain,obs).side,'sell')
for(const damage of [g=>g.nodes.push(g.nodes[0]),g=>g.edges[0]=['n3','n2'],g=>g.nodes[3].params.cap=Infinity,g=>g.nodes[0].type='eval',g=>g.nodes[3].params.cap=1.3]){
  const g=clone();damage(g);assert.throws(()=>validateGraph(g))
}
const cycle=structuredClone(gain);cycle.nodes.push(makeNode('gain','n10'));cycle.edges=[...DEFAULT_GRAPH.edges,['n9','n10'],['n10','n9']]
assert.throws(()=>validateGraph(cycle))
const f=(sequence,fields)=>JSON.stringify({version:1,mode:'observed',instrument:'EDU',sequence,utcMs:1000+sequence,...fields})
const book={type:'snapshot',bids:[[10,2]],asks:[[11,3]]},increment={type:'level',side:'bid',price:10,quantity:4}
const r=inspectFeed([f(1,book),f(2,increment),f(2,increment),f(4,increment),f(5,book)].join('\n'),2000)
assert.equal(r.gaps,1);assert.equal(r.duplicates,1);assert.equal(r.updates,1);assert.equal(r.ignored,1);assert.equal(r.instruments[0].valid,true)
assert.throws(()=>inspectFeed(f(1,{...book,asks:[[10,2]]}),2000))
assert.throws(()=>inspectFeed(f(1,{...book,mode:'synthetic'}),2000))
assert.throws(()=>inspectFeed(f(1,{...book,utcMs:65000}),2000))
const q=[{bid:1,ask:5},{bid:1,ask:5},null,{bid:2,ask:6},{bid:3,ask:7}]
assert.deepEqual(quoteProperties(q),{transitions:2,bidUnchanged:1,askUnchanged:1,bothUnchanged:1,coDirectional:1})
assert.deepEqual(differences([{seed:1,v:3},{seed:2,v:5}],[{seed:2,v:4},{seed:1,v:8}],'v'),[-1,5])
assert.throws(()=>differences([{seed:1,v:2}],[{seed:2,v:4}],'v'))
assert.deepEqual(describe([1,null,3]),{n:2,mean:2,min:1,max:3})
const c=costs({quantity:10,filled:4,notional:408,fees:2,arrivalPrice:100,terminalPrice:103})
assert.equal(c.shortfall,28);assert.equal(c.opportunityCost,18);assert.equal(c.completion,.4)
assert.equal(costs({quantity:10,filled:0,notional:0,fees:0,arrivalPrice:100,terminalPrice:105}).averagePrice,null)
assert.throws(()=>costs({quantity:5,filled:6,notional:500,fees:0,arrivalPrice:100,terminalPrice:100}))
console.log('PASS: typed graph, bounded inputs, causal quotes, feed resynchronization, paired metrics and residual opportunity costs.')
