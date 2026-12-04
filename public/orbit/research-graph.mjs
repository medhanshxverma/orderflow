// One typed acyclic strategy path, interpreted from a fixed vocabulary.
export const NODE_TYPES = Object.freeze({
  market:    {label:'Delivered quotes', input:null, output:'quote'},
  imbalance: {label:'Depth imbalance', input:'quote', output:'signal'},
  gain:      {label:'Signal gain', input:'signal', output:'signal', param:'factor', min:-3, max:3, initial:1},
  threshold: {label:'Threshold', input:'signal', output:'direction', param:'threshold', min:0, max:1, initial:.18},
  risk:      {label:'Inventory cap', input:'direction', output:'intent', param:'cap', min:1, max:300, initial:160},
  ioc:       {label:'IOC child size', input:'intent', output:'child', param:'size', min:1, max:12, initial:3},
  ledger:    {label:'Portfolio ledger', input:'child', output:'account'},
  evaluate:  {label:'Fill evaluation', input:'account', output:'summary'},
  report:    {label:'Decision report', input:'summary', output:null}
})
const base=['market','imbalance','threshold','risk','ioc','ledger','evaluate','report']
export function makeNode(type,id){
  if(!Object.hasOwn(NODE_TYPES,type))throw Error('Unknown node type')
  const d=NODE_TYPES[type]
  return {id,type,params:d.param?{[d.param]:d.initial}:{}}
}
export const DEFAULT_GRAPH={version:1,nodes:base.map((type,i)=>makeNode(type,'n'+(i+1))),
  edges:base.slice(1).map((_,i)=>['n'+(i+1),'n'+(i+2)])}
const validId=id=>typeof id==='string'&&/^n[1-9][0-9]{0,3}$/.test(id)
function pathFor(graph){
  if(!graph||graph.version!==1||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||
     graph.nodes.length<8||graph.nodes.length>12||graph.edges.length!==graph.nodes.length-1)throw Error('Use 8–12 nodes connected in one complete path')
  const byId=new Map(),counts=new Map(),from=new Map(),to=new Set()
  for(const node of graph.nodes){
    if(!node||!validId(node.id)||byId.has(node.id)||!Object.hasOwn(NODE_TYPES,node.type))throw Error('Unknown node type, duplicate or invalid node ID')
    if(!node.params||typeof node.params!=='object'||Array.isArray(node.params))throw Error('Invalid node parameters')
    const d=NODE_TYPES[node.type], entries=Object.keys(node.params)
    if(entries.length!==Number(Boolean(d.param))||(d.param&&entries[0]!==d.param))throw Error('Unexpected or missing node parameter')
    if(d.param){
      const v=node.params[d.param]
      if(!Number.isFinite(v)||v<d.min||v>d.max||(['risk','ioc'].includes(node.type)&&!Number.isInteger(v)))throw Error(d.label+' parameter is out of range')
    }
    byId.set(node.id,node);counts.set(node.type,(counts.get(node.type)??0)+1)
  }
  if(base.some(t=>counts.get(t)!==1))throw Error('Each required stage must occur exactly once')
  for(const edge of graph.edges){
    if(!Array.isArray(edge)||edge.length!==2)throw Error('An edge needs a source and destination')
    const [a,b]=edge, source=byId.get(a),dest=byId.get(b)
    if(!source||!dest||a===b||from.has(a)||to.has(b)||!NODE_TYPES[source.type].output||
      NODE_TYPES[source.type].output!==NODE_TYPES[dest.type].input)throw Error('Incompatible, repeated or missing port')
    from.set(a,b);to.add(b)
  }
  let node=graph.nodes.find(n=>n.type==='market')
  const path=[], visited=new Set()
  while(node){
    if(visited.has(node.id))throw Error('Cycle detected')
    visited.add(node.id);path.push(node);node=byId.get(from.get(node.id))
  }
  if(path.length!==graph.nodes.length||path.at(-1).type!=='report')throw Error('Cycle or disconnected stage')
  return path
}
export function validateGraph(graph){
  const path=pathFor(graph)
  return {version:1,nodes:path.map(n=>({id:n.id,type:n.type,params:{...n.params}})),edges:path.slice(1).map((n,i)=>[path[i].id,n.id])}
}
export function evaluateGraph(graph,observed){
  const path=pathFor(graph)
  const {bid,ask,bidSize,askSize,inventory}=observed
  if(![bid,ask,bidSize,askSize,inventory].every(Number.isFinite)||bid<=0||ask<=bid||bidSize<=0||askSize<=0||inventory<0)
    return {side:null,quantity:0,signal:null,threshold:null,reason:'incomplete delivered quote'}
  let signal=(bidSize-askSize)/(bidSize+askSize), threshold=0, side=null, quantity=0
  for(const {type,params} of path){
    if(type==='gain')signal=Math.min(1,Math.max(-1,signal*params.factor))
    if(type==='threshold'){threshold=params.threshold;side=signal>threshold?'buy':signal< -threshold?'sell':null}
    if(type==='risk')quantity=side==='buy'?Math.max(0,params.cap-inventory):side==='sell'?inventory:0
    if(type==='ioc')quantity=Math.min(quantity,params.size)
  }
  return {side:quantity?side:null,quantity,signal,threshold,reason:!side?'inside threshold':!quantity?'inventory constraint':'IOC intent'}
}
