export const SEEDS=[19,37,71,97,137,173,229,311]
export const POLICIES=['Immediate','TWAP','VWAP','POV','Adaptive']
export const LIQUIDITY=[4,16,32]
export const LATENCY=[1,4,12]
export function describe(values){
  const valid=values.filter(Number.isFinite)
  if(!valid.length)return {n:0,mean:null,min:null,max:null}
  return {n:valid.length,mean:valid.reduce((a,b)=>a+b,0)/valid.length,min:Math.min(...valid),max:Math.max(...valid)}
}
export function differences(controls,changed,field){
  const bySeed=new Map(controls.map(r=>[r.seed,r]))
  if(bySeed.size!==controls.length||changed.length!==controls.length||new Set(changed.map(r=>r.seed)).size!==changed.length)throw Error('Expected unique paired seeds')
  return changed.map(r=>{
    const base=bySeed.get(r.seed)
    if(!base)throw Error('Missing control seed')
    return Number.isFinite(r[field])&&Number.isFinite(base[field])?r[field]-base[field]:null
  })
}
export function quoteProperties(quotes,stride=1){
  const out={transitions:0,bidUnchanged:0,askUnchanged:0,bothUnchanged:0,coDirectional:0}
  let prev=null,t=0
  for(const q of quotes){
    if(!q||!Number.isFinite(q.bid)||!Number.isFinite(q.ask)||q.ask<=q.bid){prev=null;t=0;continue}
    if(t++%stride)continue
    if(prev){
      const db=q.bid-prev.bid,da=q.ask-prev.ask
      out.transitions++;out.bidUnchanged+=Number(db===0);out.askUnchanged+=Number(da===0)
      out.bothUnchanged+=Number(!db&&!da);out.coDirectional+=Number(db*da>0)
    }
    prev=q
  }
  return out
}
export function costs({quantity,filled,notional,fees,arrivalPrice,terminalPrice}){
  if(![quantity,filled,notional,fees].every(Number.isSafeInteger)||quantity<=0||filled<0||filled>quantity||notional<0||fees<0)throw Error('Invalid execution totals')
  const residual=quantity-filled
  const validArrival=Number.isFinite(arrivalPrice)&&arrivalPrice>0
  const opportunityCost=residual===0?0:validArrival&&Number.isFinite(terminalPrice)?residual*(terminalPrice-arrivalPrice):null
  const filledCost=validArrival?notional-filled*arrivalPrice+fees:null
  const shortfall=filledCost===null||opportunityCost===null?null:filledCost+opportunityCost
  return {completion:filled/quantity,averagePrice:filled?notional/filled:null,residual,opportunityCost,filledCost,shortfall,
    shortfallBps:shortfall===null?null:10000*shortfall/(arrivalPrice*quantity)}
}
export const AXES={
  liquidity:{label:'Maker quote size',unit:'shares',values:LIQUIDITY},
  latency:{label:'Message latency',unit:'ms',values:LATENCY},
  decisionLatency:{label:'Decision latency',unit:'ms',values:[1,6,18]},
  extraNoise:{label:'Additional noise agents',unit:'agents',values:[0,2,4]},
  parentQuantity:{label:'Parent quantity',unit:'shares',values:[20,40,80]},
  horizon:{label:'Session horizon',unit:'ms',values:[240,420,600]},
  feeBps:{label:'Base venue fee',unit:'bp',values:[0,2,8]},
  band:{label:'Risk price band',unit:'price units',values:[1000,4000,16000]},
  shock:{label:'Reference shock',unit:'price units',values:[-1800,0,1800]},
  router:{label:'Venue routing',unit:'rule',values:['price','fee','split']}
}
