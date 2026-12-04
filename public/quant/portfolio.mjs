// Daily fixes and event quotes share a long-only, immediate-or-cancel execution model.
// Store money in integer millionths of USD. Gross P&L excludes commissions.
const SCALE=1e6;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function stdev(samples){
  if(samples.length<2)return 0;
  const center=mean(samples);
  return Math.sqrt(samples.reduce((sum,x)=>sum+(x-center)**2,0)/(samples.length-1));
}
function checkInt(n,lo,hi,name) {
  if(!Number.isSafeInteger(n)||n<lo||n>hi) throw new RangeError(`Invalid ${name}`);
  return n;
}
function checkPrice(value) {
  if(!Number.isFinite(value)||value<=0||value>100000)throw new RangeError('Invalid price');
  return Math.round(value*SCALE);
}
export function account(initial=10000) {
  checkInt(initial,1,1e8,'starting cash');
  return {initial:initial*SCALE,cash:initial*SCALE,shares:0,cost:0,realized:0,fees:0};
}
export function fill(book, signedQty, price, feeBps) {
  checkInt(signedQty,-10000,10000,'quantity'); checkInt(feeBps,0,100,'commission');
  const unit=checkPrice(price), qty=Math.abs(signedQty), gross=unit*qty;
  checkInt(gross,0,Number.MAX_SAFE_INTEGER,'notional');
  const fee=Math.round(gross*(feeBps/10000));
  if(signedQty>0 && gross+fee>book.cash)throw new RangeError('Insufficient cash');
  if(signedQty<0 && qty>book.shares)throw new RangeError('Exceeds inventory');
  const allocated=signedQty<0?(qty===book.shares?book.cost:Math.round(book.cost*(qty/book.shares))):0;
  const next={
    cash:book.cash-Math.sign(signedQty)*gross-fee, shares:book.shares+signedQty,
    cost:book.cost+(signedQty>0?gross:-allocated),
    realized:book.realized+(signedQty<0?gross-allocated:0), fees:book.fees+fee
  };
  if(!Object.values(next).every(Number.isSafeInteger))throw new RangeError('Account exceeds exact integer precision');
  Object.assign(book,next);
  return {quantity:signedQty,price:unit/SCALE,fee:fee/SCALE};
}
export function mark(book,price) {
  const value=book.shares*checkPrice(price), equity=book.cash+value;
  if(!Number.isSafeInteger(value)||!Number.isSafeInteger(equity))throw new RangeError('Mark exceeds exact integer precision');
  if(equity-book.initial!==book.realized+(value-book.cost)-book.fees)throw new Error('Ledger reconciliation failure');
  return {cash:book.cash/SCALE,shares:book.shares,basis:book.shares?book.cost/SCALE/book.shares:0,
    realized:book.realized/SCALE,unrealized:(value-book.cost)/SCALE,fees:book.fees/SCALE,equity:equity/SCALE,value:value/SCALE};
}
export function risk(returns) {
  if(!returns.length||returns.some(r=>!Number.isFinite(r)))throw new RangeError('Finite returns required');
  const sorted=returns.slice().sort((a,b)=>a-b), count=Math.max(1,Math.ceil(.05*sorted.length));
  const vol=stdev(returns);
  return {historicalVaR:0-sorted[count-1],expectedShortfall:0-mean(sorted.slice(0,count)),
    parametricVaR:1.64485362695*vol-mean(returns),annualVol:vol*Math.sqrt(252)};
}
export function fxBars(rows,signals) {
  const forecasts=new Map(signals?.decisions.map(([date,available,scores])=>[date,{available,scores}])??[]);
  return rows.map(([date,price])=>({date,price,forecast:forecasts.get(date)}));
}
export function eventBars(rows) {
  // Users supply top-of-book rows at strictly increasing event IDs, ordered by exchange time.
  return rows.map(({seq,time,bid,ask,bidSize,askSize,score})=>{
    checkPrice(bid);checkPrice(ask);checkInt(seq,1,1e9,'sequence');
    if(ask<bid)throw new RangeError('Crossed quote');
    checkInt(bidSize,0,1e8,'bid size');checkInt(askSize,0,1e8,'ask size');
    return {seq,date:time,price:(bid+ask)/2,bid,ask,bidSize,askSize,score};
  });
}
function imbalance(b){const sum=b.bidSize+b.askSize;return sum?(b.bidSize-b.askSize)/sum:0;}
export function orderFlow(now,prev) {
  // Signed change in top-level bid and ask supply, accounting for price moves.
  return (now.bid>=prev.bid?now.bidSize:0)-(now.bid<=prev.bid?prev.bidSize:0)
    -(now.ask<=prev.ask?now.askSize:0)+(now.ask>=prev.ask?prev.askSize:0);
}
export function backtest(bars, params={}) {
  const opt={method:'Momentum',lookback:12,fee:2,halfSpread:1,slippage:1,delay:1,limit:2000,capacity:600,initial:10000,mode:'daily',...params};
  for(const [k,lo,hi] of [['lookback',3,120],['fee',0,100],['halfSpread',0,100],['slippage',0,100],['delay',1,20],['limit',1,10000],['capacity',1,10000]])checkInt(opt[k],lo,hi,k);
  const methods=['Momentum','Mean reversion','Moving-average cross','Buy and hold','Book imbalance','Order flow imbalance','Model score'];
  if(!methods.includes(opt.method)||!['daily','event'].includes(opt.mode))throw new RangeError('Invalid strategy or environment');
  if(opt.mode==='daily'&&['Book imbalance','Order flow imbalance'].includes(opt.method))throw new RangeError('Strategy requires market quotes');
  if(bars.length<opt.lookback+opt.delay+2)throw new RangeError('Insufficient observations');
  const book=account(opt.initial), decisions=[], trades=[], curve=[], returns=[], posValue=[];
  let requested=0, executed=0, turnover=0, peak=opt.initial, maxDD=0, spreadSlip=0, lastAvailable=-1, volume=0;
  for(let i=0;i<bars.length;i++) {
    const b=bars[i];checkPrice(b.price);
    if(i && (opt.mode==='event'?b.seq<=bars[i-1].seq:b.date<=bars[i-1].date))throw new RangeError('Observations must be strictly ordered');
    const d=decisions[i-opt.delay];
    if(d) {
      const gap=d.target-book.shares;
      if(gap) {
        requested+=Math.abs(gap);
        const sign=Math.sign(gap);
        const quote=opt.mode==='event'?(sign>0?b.ask:b.bid):b.price*(1+sign*opt.halfSpread/10000);
        const price=checkPrice(quote*(1+sign*opt.slippage/10000))/SCALE;
        const size=opt.mode==='event'?(sign>0?b.askSize:b.bidSize):opt.capacity;
        const budget=sign>0?Math.floor(book.cash/(checkPrice(price)*(1+opt.fee/10000))):book.shares;
        const qty=Math.max(0,Math.min(Math.abs(gap),size,budget,opt.capacity));
        if(qty) {
          const cost=fill(book,sign*qty,price,opt.fee);
          spreadSlip+=qty*sign*(price-b.price);turnover+=qty*price;executed+=qty;volume+=cost.fee;
          trades.push({decision:d.date,available:d.available,signal:d.signal,target:d.target,requested:gap,fillDate:b.date,...cost,mark:b.price,...mark(book,b.price)});
        }
      }
    }
    const state=mark(book,b.price), prev=curve.at(-1)?.equity??opt.initial;
    peak=Math.max(peak,state.equity);maxDD=Math.max(maxDD,1-state.equity/peak);
    if(i) returns.push(state.equity/prev-1);
    curve.push({date:b.date,equity:state.equity});posValue.push(state.value/state.equity);
    if(opt.mode==='daily') {
      const cutoff=Date.parse(b.date)-14*86400000;
      while(lastAvailable+1<=i && Date.parse(bars[lastAvailable+1].date)<=cutoff)lastAvailable++;
    } else lastAvailable=i;
    if(opt.mode==='daily'&&opt.method==='Model score'){
      const forecast=b.forecast,signal=forecast?.scores[opt.delay-1];
      if(!Number.isFinite(signal)||!(Date.parse(b.date)-Date.parse(forecast.available)>=14*86400000))throw Error('Timestamped holdout prediction unavailable');
      decisions[i]={date:b.date,available:forecast.available,signal,target:signal>0?opt.limit:0};
      continue;
    }
    const j=lastAvailable;
    if(j<opt.lookback)continue;
    const win=bars.slice(j-opt.lookback+1,j+1).map(row=>row.price), latest=bars[j];
    let signal;
    switch(opt.method){
      case 'Buy and hold': signal=1;break;
      case 'Mean reversion': signal=mean(win)/latest.price-1;break;
      case 'Moving-average cross':signal=mean(win.slice(-3))/mean(win)-1;break;
      case 'Book imbalance':signal=imbalance(latest);break;
      case 'Order flow imbalance':signal=orderFlow(latest,bars[j-1]);break;
      case 'Model score':signal=latest.score;if(!Number.isFinite(signal))throw new RangeError('Timestamped model score required');break;
      default:signal=latest.price/bars[j-opt.lookback].price-1;
    }
    decisions[i]={date:b.date,available:latest.date,signal,target:signal>0?opt.limit:0};
  }
  const end=mark(book,bars.at(-1).price),net=end.equity/opt.initial-1, stats=risk(returns);
  const sigma=stdev(returns), downside=Math.sqrt(mean(returns.map(r=>Math.min(0,r)**2)));
  const daily=opt.mode==='daily', unit=Math.sqrt(252);
  return {end,curve,returns,trades,net,gross:(end.equity+volume+spreadSlip)/opt.initial-1,
    benchmark:bars.at(-1).price/bars[0].price-1,annualReturn:daily?Math.pow(1+net,252/returns.length)-1:null,
    ...stats,annualVol:daily?stats.annualVol:null,sharpe:daily&&sigma?unit*mean(returns)/sigma:null,
    sortino:daily&&downside?unit*mean(returns)/downside:null,maxDD,turnover:turnover/opt.initial,
    fillRate:requested?executed/requested:null,exposure:mean(posValue),spreadSlip,requested,executed};
}
