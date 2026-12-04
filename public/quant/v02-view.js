// Runs inside the route's detached-safe mount. Evidence is fetched on expansion.
export function addV2(root,route,helpers){
  const {data,table,select,metrics,fmt,pct,chart}=helpers;
  const details=document.createElement('details');
  details.className='qsection qv2';
  const title={quant:'New study · Directional forecasts on four held-out days',strategy:'New study · Execution cost, queue position and delay',risk:'New study · Forecast intervals across market periods'};
  const summary=document.createElement('summary');summary.textContent=title[route];
  details.append(summary);
  const panel=document.createElement('div');panel.className='qv2body';details.append(panel);
  root.querySelector('.qhead').after(details);
  let loaded=false;
  details.ontoggle=async()=>{
    if(!details.open||loaded)return;
    loaded=true;
    panel.setAttribute('aria-busy','true');panel.textContent='Loading recorded results…';
    try{
      if(route==='quant'){
        const r=await data('fi-v02.json'),dates=r.days.slice(6).map(d=>d.date),names=Object.keys(r.models);
        panel.innerHTML='<p>Four Helsinki equity trading days were reserved for evaluation. Model fitting, probability calibration and decision selection each finished on earlier days.</p><div class="qtoolbar">'+
          select('v2model','Classifier',names,'Balanced forest')+select('v2decision','Decision rule',Object.keys(r.models[names[0]].decisions),'Selected threshold')+
          select('v2period','Test period',['All four days',...dates],'All four days')+'</div><div class="qv2out"></div>';
        function draw(){
          const name=panel.querySelector('[name=v2model]').value,rule=panel.querySelector('[name=v2decision]').value,day=dates.indexOf(panel.querySelector('[name=v2period]').value);
          const m=r.models[name],d=m.decisions[rule],b=r.baselines['Training majority'],mtr=day<0?d.pooled:d.days[day],benchmark=day<0?b.pooled:b.days[day];
          panel.querySelector('.qv2out').innerHTML=metrics([['Observations',fmt(mtr.n,0)],['Macro F1',fmt(mtr.macroF1,4)],['Majority F1',fmt(benchmark.macroF1,4)]])+
            chart([{points:d.days.map(v=>v.macroF1)},{points:b.days.map(v=>v.macroF1)}],'Macro F1 by test day. Solid shows the selected decision rule; dashed shows the training-majority baseline.',v=>fmt(v,2),[dates[0],dates.at(-1)])+
            table(['Actual class','Precision','Recall','F1'],r.classOrder.map((c,i)=>[c,pct(mtr.precision[i]),pct(mtr.recall[i]),fmt(mtr.f1[i],3)]))+
            table(['Probability metric · all four days','Before calibration','After day-5 calibration'],[['Brier score',fmt(m.unmapped.brier,4),fmt(m.calibrated.brier,4)],['Log loss',fmt(m.unmapped.nll,4),fmt(m.calibrated.nll,4)]])+
            '<p>Calibration uses June 7. June 8 selected a directional multiplier of '+m.thresholdMultiplier+' for this model. Expected-cost decisions use a fixed three-class loss matrix. Macro F1 weights all classes equally. These results condition on identifiable forward transitions and establish no executable P&amp;L.</p><p class="qmeta">Derived from FI-2010 by Ntakaris, Magris, Kanniainen, Gabbouj and Iosifidis / BigDataFinance. <a href="https://etsin.fairdata.fi/dataset/73eb48d7-4dbc-4a10-a52a-da745b47a649">Dataset</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>';
        }
        panel.addEventListener('change',draw);draw();
      }else if(route==='strategy'){
        const r=await data('execution-v02.json');
        panel.innerHTML='<p>Compare independent 2023 and 2024 runs with the same pre-2023 execution-aware model. Each starts with USD 10,000. Every selected configuration reran the ledger at indicative EUR/USD fixes.</p><div class="qtoolbar">'+
          select('v2delay','Delay · fixes',['1','5'],'1')+select('v2cap','Liquidity cap · EUR',['100','600','2000'],'600')+select('v2fee','Commission · bps',['0','2','10'],'2')+
          '</div><div class="qv2fx"></div><h3>Joining a synthetic FIFO queue</h3><p>For each setting, 64 seeded runs submitted a 24-share passive bid to the C++ engine. Future market sells and additional bids are identical across queue scenarios. Unfilled shares expire after step eight.</p><div class="qtoolbar">'+
          select('v2ahead','Shares initially ahead',['0','12','36'],'12')+'</div><div class="qv2queue"></div>';
        function draw(){
          const n=k=>Number(panel.querySelector('[name='+k+']').value);
          const fx=r.fx.filter(v=>v.delay===n('v2delay')&&v.capacity===n('v2cap')&&v.fee===n('v2fee'));
          panel.querySelector('.qv2fx').innerHTML=table(['Year','Fills','Share fill rate¹','Net return','Max drawdown'],fx.map(v=>[v.year,v.fills,pct(v.fillRate),pct(v.net,3),pct(v.drawdown,3)]))+'<p class="qmeta">¹ Filled EUR units divided by requested EUR units. The benchmark supplies no executable size.</p>';
          const q=r.queues.filter(v=>v.ahead===n('v2ahead'));
          panel.querySelector('.qv2queue').innerHTML=table(['Arrival delay · steps','Full','Partial','Unfilled','Share fill rate'],q.map(v=>[v.delay,v.full,v.partial,v.unfilled,pct(v.shareFillRate)]));
        }
        panel.addEventListener('change',draw);draw();
      }else{
        const [intervals,equity]=await Promise.all([data('fx-intervals-v02.json'),data('equity-v02.json')]);
        panel.innerHTML='<p>Nominal 90% bands use absolute calibration residuals from an earlier period. Observed coverage can change when volatility changes.</p>'+
          table(['FX delay','Test year','Half width · bp','Observations','Covered'],intervals.flatMap(v=>Object.entries(v.test).map(([year,m])=>[v.delay,year,fmt(v.halfWidthBp),m.n,pct(m.coverage)])))+
          '<h3>New York equity index</h3><p>For the reconstructed 2021-vintage index of historical NYSE equities, price-only returns exclude dividends. Monthly intervals use 1890–99 calibration errors. The two evaluation periods exclude the 1914 closure.</p>'+
          table(['Forecast','Evaluation months','RMSE · pp','90% band coverage'],Object.entries(equity.periods).flatMap(([method,eras])=>eras.map(v=>[method,v.firstDecisionMonth+' – '+v.lastTargetMonth,fmt(v.rmsePctPoints,3),pct(v.coverage)])))+
          '<p class="qmeta">Data made available through the International Center for Finance at Yale University. <a href="https://som.yale.edu/centers/international-center-for-finance/data/historical-financial-research-data/new-york-exchange">Source and revisions</a>.</p>';
      }
      const link=document.createElement('a');link.href='https://github.com/medhanshxverma/orderflow/blob/main/quant/v02/REPORT.md';link.textContent='Read the protocol, results and limitations';panel.append(link);
    }catch(error){
      loaded=false;panel.textContent='Results unavailable. Close and reopen this study to retry.';
    }finally{panel.removeAttribute('aria-busy');}
  };
}
