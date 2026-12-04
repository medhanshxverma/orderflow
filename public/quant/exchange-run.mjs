import {account,fill,mark} from './portfolio.mjs';

export function runExchange(engine, {seed=42, fee=2, limit=40, threshold=.18}={}) {
  if(!Number.isSafeInteger(seed)||seed<1||seed>1e9 || !Number.isInteger(limit)||limit<1||limit>80 ||
     !Number.isInteger(fee)||fee<0||fee>100||!Number.isFinite(threshold)||threshold<0||threshold>1)throw Error('Invalid exchange experiment');
  engine.reset();
  let state=seed,command=0,id=0,mid=10000,frame={book:[]},previous=null;
  const book=account(10000),curve=[],trades=[];
  let requests=0,executions=0,drawdown=0,peak=10000;
  function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  function submit(op,order,side,price,qty){
    frame=engine.submit([++command,op,order,side,price,qty,op===1?1:0,0]);
    if(frame.result!=='ok')throw Error('Engine rejected scenario instruction: '+frame.result);
    return frame;
  }
  for(let event=1;event<=120;event++){
    for(const resting of frame.book.slice())submit(2,resting.id,resting.side,0,0);
    mid+=Math.round((random()-.5)*8);
    const bidSize=2+Math.floor(random()*45),askSize=2+Math.floor(random()*45);
    submit(0,++id,0,(mid-1)*100,bidSize);
    submit(0,++id,1,(mid+1)*100,askSize);
    // The preceding decision sees none of the quantities or prices above.
    if(previous){
      const delta=previous.target-book.shares,side=delta>0?0:1;
      const budget=side===0?Math.floor(book.cash/((mid+1)*10000*(1+fee/10000))):book.shares;
      const qty=Math.min(Math.abs(delta),budget);
      if(qty){
        const order=++id,response=submit(1,order,side,0,qty);
        requests+=qty;
        for(const trade of response.events.filter(e=>e.kind==='trade')){
          executions+=trade.qty;
          const entry=fill(book,side===0?trade.qty:-trade.qty,trade.price/10000,fee);
          trades.push({...entry,event,decision:previous.event,signal:previous.signal,target:previous.target,order,resting:trade.other,sequence:trade.seq,...mark(book,mid/100)});
        }
      }
    }
    const depth=[0,0];
    for(const resting of frame.book)depth[resting.side]+=resting.shown;
    const signal=depth[0]+depth[1]?(depth[0]-depth[1])/(depth[0]+depth[1]):0;
    previous={event,signal,target:signal>threshold?limit:0};
    const ledger=mark(book,mid/100);peak=Math.max(peak,ledger.equity);
    drawdown=Math.max(drawdown,1-ledger.equity/peak);
    curve.push(ledger.equity);
  }
  return {end:mark(book,mid/100),curve,trades,requests,executions,drawdown,commands:command};
}
