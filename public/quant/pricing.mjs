// Per-unit prices under a continuous yield and continuously compounded rate.
function requireRange(value, lo, hi, name) {
  if (!Number.isFinite(value) || value < lo || value > hi) {
    throw new RangeError(`${name} must be between ${lo} and ${hi}`);
  }
}
function validate({s,k,t,r,q,v,kind}) {
  requireRange(s, 0.000001, 1e8, 'Spot');
  requireRange(k, 0.000001, 1e8, 'Strike');
  requireRange(t, 0, 30, 'Years');
  requireRange(r, -1, 1, 'Rate');
  requireRange(q, -1, 1, 'Yield');
  requireRange(v, 0, 5, 'Volatility');
  if (!['call','put'].includes(kind)) throw new RangeError('Select call or put');
}
const pdf = x => Math.exp(-x*x/2)/Math.sqrt(2*Math.PI);
function cdf(x) {
  // Abramowitz & Stegun 26.2.17, absolute error below 7.5e-8.
  const u=1/(1+0.2316419*Math.abs(x));
  const tail=pdf(x)*u*(0.319381530+u*(-0.356563782+u*(1.781477937+u*(-1.821255978+u*1.330274429))));
  return x<0 ? tail : 1-tail;
}
export function bounds(o) {
  validate(o);
  const spot=o.s*Math.exp(-o.q*o.t), strike=o.k*Math.exp(-o.r*o.t);
  return o.kind==='call' ? [Math.max(0,spot-strike),spot] : [Math.max(0,strike-spot),strike];
}
export function bsm(o) {
  const [lower,upper]=bounds(o);
  const {s,k,t,r,q,v,kind}=o, sign=kind==='call'?1:-1;
  if(t===0 || v===0) {
    // The price limit is well-defined. Greeks at discontinuities are left unspecified.
    return {price:lower,delta:null,gamma:null,theta:null,vega:null,rho:null};
  }
  const rt=Math.sqrt(t), dr=Math.exp(-r*t), dq=Math.exp(-q*t);
  const d1=(Math.log(s/k)+(r-q+v*v/2)*t)/(v*rt), d2=d1-v*rt;
  const n1=cdf(sign*d1), n2=cdf(sign*d2);
  return {
    price:Math.min(upper,Math.max(lower,sign*(s*dq*n1-k*dr*n2))),
    delta:sign*dq*n1, gamma:dq*pdf(d1)/(s*v*rt),
    theta:-s*dq*pdf(d1)*v/(2*rt)+sign*(q*s*dq*n1-r*k*dr*n2),
    vega:s*dq*pdf(d1)*rt, rho:sign*k*t*dr*n2
  };
}
export function impliedVol(o, price) {
  const [lo,hi]=bounds(o);
  if (!Number.isFinite(price) || price<lo || price>=hi || !o.t) throw new RangeError('Price outside finite-volatility bounds or option expired');
  if(price===lo) return 0;
  let left=0,right=5;
  if(bsm({...o,v:right}).price<price) throw new RangeError('Volatility exceeds solver bracket of 500%');
  for(let i=0;i<70;i++) {
    const mid=(left+right)/2;
    if(bsm({...o,v:mid}).price<price) left=mid; else right=mid;
  }
  return (left+right)/2;
}
export function tree(o, steps=256, american=false) {
  validate(o);
  if(!Number.isInteger(steps)||steps<1||steps>2048) throw new RangeError('Use 1–2048 tree steps');
  const {s,k,t,r,q,v,kind}=o, sign=kind==='call'?1:-1;
  const payoff=x=>Math.max(0,sign*(x-k));
  if(t===0) return payoff(s);
  const dt=t/steps, h=v*Math.sqrt(dt), discount=Math.exp(-r*dt);
  if(v===0) {
    let value=bsm(o).price;
    if(american) for(let n=0;n<steps;n++) value=Math.max(value, Math.exp(-r*n*dt)*payoff(s*Math.exp((r-q)*n*dt)));
    return value;
  }
  if(h*steps>670) throw new RangeError('Tree exceeds floating-point range');
  const up=Math.exp(h),down=1/up, p=(Math.expm1((r-q)*dt)-Math.expm1(-h))/(up-down);
  if(p<0||p>1) throw new RangeError('Increase tree steps to admit risk-neutral probabilities');
  const values=Array.from({length:steps+1},(_,j)=>payoff(s*Math.exp(h*(2*j-steps))));
  for(let n=steps-1;n>=0;n--) for(let j=0;j<=n;j++) {
    const hold=discount*((1-p)*values[j]+p*values[j+1]);
    values[j]=american?Math.max(hold,payoff(s*Math.exp(h*(2*j-n)))):hold;
  }
  return values[0];
}
export function monteCarlo(o, contract='european', pairs=2000, steps=32, seed=42, barrier=130) {
  validate(o);
  if(!['european','asian','up-and-out'].includes(contract)) throw new RangeError('Unknown payoff');
  if(!Number.isInteger(pairs)||pairs<2||pairs>25000||!Number.isInteger(steps)||steps<1||steps>252) throw new RangeError('Invalid simulation budget');
  requireRange(barrier,0.000001,1e8,'Barrier');
  let state=seed>>>0;
  function uniform() { state=(Math.imul(state,1664525)+1013904223)>>>0; return (state+0.5)/4294967296; }
  const dt=o.t/steps,drift=(o.r-o.q-o.v*o.v/2)*dt,scale=o.v*Math.sqrt(dt),sign=o.kind==='call'?1:-1;
  const discount=Math.exp(-o.r*o.t);
  let mean=0,m2=0;
  for(let n=1;n<=pairs;n++) {
    let a=o.s,b=o.s,sumA=0,sumB=0,maxA=a,maxB=b;
    for(let i=0;i<steps;i++) {
      const z=Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
      a*=Math.exp(drift+scale*z); b*=Math.exp(drift-scale*z);
      sumA+=a; sumB+=b; maxA=Math.max(a,maxA); maxB=Math.max(b,maxB);
    }
    const payoff=(end,sum,peak)=> contract==='up-and-out'&&peak>=barrier ? 0 : Math.max(0,sign*((contract==='asian'?sum/steps:end)-o.k));
    const value=discount*(payoff(a,sumA,maxA)+payoff(b,sumB,maxB))/2;
    const delta=value-mean; mean+=delta/n; m2+=delta*(value-mean);
  }
  const se=Math.sqrt(m2/((pairs-1)*pairs));
  return {price:mean,se,low:mean-1.96*se,high:mean+1.96*se,paths:2*pairs,steps,seed};
}
export function futures(o) {validate(o);return o.s*Math.exp((o.r-o.q)*o.t);}
export function payoff(legs,spot,multiplier=100) {
  if(!Number.isFinite(spot)||spot<0||!Number.isFinite(multiplier)||multiplier<=0) throw new RangeError('Invalid payoff scenario');
  return legs.reduce((total,{kind,k,units,premium})=>{
    const intrinsic=kind==='call'?Math.max(0,spot-k):kind==='put'?Math.max(0,k-spot):spot-k;
    return total+units*multiplier*(intrinsic-premium);
  },0);
}
// Linear between strikes, with an explicit right-tail slope.
export function payoffLimits(legs) {
  const knots=[...new Set([0,...legs.map(l=>l.k)])].sort((a,b)=>a-b);
  const values=knots.map(x=>payoff(legs,x)), roots=[];
  const slope=legs.filter(l=>l.kind!=='put').reduce((n,l)=>n+100*l.units,0);
  for(let i=0;i<knots.length;i++) {
    if(values[i]===0) roots.push(knots[i]);
    if(i && values[i]*values[i-1]<0) roots.push(knots[i-1]-values[i-1]*(knots[i]-knots[i-1])/(values[i]-values[i-1]));
  }
  const last=knots.length-1;
  if(slope && values[last]*slope<0) roots.push(knots[last]-values[last]/slope);
  return {min:slope<0?-Infinity:Math.min(...values),max:slope>0?Infinity:Math.max(...values),roots};
}

// Buy one longer-dated call and sell one shorter-dated call at the same strike.
// P&L is measured at the short leg's expiry. Initial premiums are unfinanced.
export function calendarPosition(o,extraYears,scenarioSpot,multiplier=100) {
  requireRange(extraYears,1/365,10,'Additional maturity');
  requireRange(scenarioSpot,0,1e8,'Scenario spot');
  requireRange(multiplier,1,10000,'Multiplier');
  const near={...o,kind:'call'}, far={...near,t:near.t+extraYears};
  const shortValue=bsm(near),longValue=bsm(far), debit=longValue.price-shortValue.price;
  const farMark=spot=>spot===0?0:bsm({...near,s:spot,t:extraYears}).price;
  const intrinsic=spot=>Math.max(0,spot-near.k);
  const pnl=spot=>multiplier*(farMark(spot)-intrinsic(spot)-debit);
  const greeks={};
  for(const g of ['delta','gamma','theta','vega','rho']){
    greeks[g]=longValue[g]===null||shortValue[g]===null?null:multiplier*(longValue[g]-shortValue[g]);
  }
  // For q>=0 the remaining call's delta is at most one, giving a peak at K.
  // For q<0 the lower bound follows from discounted intrinsic; the right tail grows.
  let min,max,lowerExact=true;
  if(near.q>0){
    min=-Infinity;max=pnl(near.k);
  }else if(near.q===0){
    min=multiplier*(Math.min(0,near.k*(1-Math.exp(-near.r*extraYears)))-debit);
    max=pnl(near.k);
  }else{
    min=multiplier*(-Math.max(0,near.k*Math.expm1((near.q-near.r)*extraYears))-debit);
    max=Infinity;
    lowerExact=near.r>=near.q;
  }
  return {nearPremium:shortValue.price,farPremium:longValue.price,debit,
    farValue:farMark(scenarioSpot),shortSettlement:intrinsic(scenarioSpot),pnl:pnl(scenarioSpot),
    residualTimeValue:farMark(scenarioSpot)-intrinsic(scenarioSpot),greeks,min,max,lowerExact,extraYears};
}
