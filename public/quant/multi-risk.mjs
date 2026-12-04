import {bsm} from './pricing.mjs';
import {risk} from './portfolio.mjs';

// Include synchronous observed fixes only. A missing leg never becomes a zero return.
export function pairedFixes(eurRows,gbpRows,start='2023'){
  const gbp=new Map(gbpRows);
  const rows=eurRows.filter(([d])=>d>=start&&gbp.has(d)).map(([date,eur])=>({date,eur,gbp:gbp.get(date)}));
  if(rows.length<2||rows.some((r,i)=>![r.eur,r.gbp].every(v=>Number.isFinite(v)&&v>0)||(i&&r.date<=rows[i-1].date)))throw Error('Insufficient aligned FX observations');
  return rows;
}
export function portfolioRisk(rows,cfg){
  const {cash,eurUnits,gbpUnits,calls,concentrationLimit,lossLimit}=cfg;
  if(!(cash>0)||![cash,eurUnits,gbpUnits,calls].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e6)||
     ![concentrationLimit,lossLimit].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Invalid portfolio or research limits');
  const last=rows.at(-1),o={s:last.eur,k:1.05,t:.5,r:.03,q:.02,v:.15,kind:'call'},g=bsm(o),n=calls*100;
  const marked=(eur,gbp,v=o.v,r=o.r)=>cash+eurUnits*eur+gbpUnits*gbp+n*bsm({...o,s:eur,v,r}).price;
  const value=marked(last.eur,last.gbp),values=[eurUnits*last.eur,n*g.price,gbpUnits*last.gbp];
  const currency=[(values[0]+values[1])/value,values[2]/value];
  const changes=rows.slice(1).map((row,i)=>[row.eur/rows[i].eur,row.gbp/rows[i].gbp]);
  const returns=changes.map(([e,b])=>marked(last.eur*e,last.gbp*b)/value-1);
  const stats=risk(returns), path=rows.map(z=>marked(z.eur,z.gbp));
  let peak=path[0],drawdown=0;
  for(const v of path){peak=Math.max(peak,v);drawdown=Math.max(drawdown,1-v/peak);}
  return {last,value,values,stats,drawdown,changes:returns.length,concentration:currency,
    flags:[Math.max(...currency)>concentrationLimit, stats.historicalVaR>lossLimit],
    deltaEur:eurUnits+n*g.delta,deltaGbp:gbpUnits,g,
    scenario(eurPct,gbpPct,volPts,ratePts){
      return marked(last.eur*(1+eurPct/100),last.gbp*(1+gbpPct/100),o.v+volPts/100,o.r+ratePts/100)-value;
    }};
}
