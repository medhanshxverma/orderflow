import {bsm,impliedVol,tree,monteCarlo,payoff,payoffLimits,futures,calendarPosition} from './pricing.mjs';
import {addV2} from './v02-view.js';
import {tenors,moneyness,surfaceData} from './surface.mjs';
import {pairedFixes,portfolioRisk} from './multi-risk.mjs';
import {backtest,fxBars} from './portfolio.mjs';

const resources=new Map();
function data(name){
  if(!resources.has(name)) resources.set(name,fetch(new URL(name,import.meta.url)).then(r=>{
    if(!r.ok)throw Error('Research file unavailable');return r.json();
  }).catch(e=>{resources.delete(name);throw e;}));
  return resources.get(name);
}
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=2)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const pct=(x,n=2)=>Number.isFinite(x)?fmt(x*100,n)+'%':'—';
const head=(section,title,desc)=>`<header class="qhead"><p class="qk">${esc(section)}</p><h1>${esc(title)}</h1><p>${esc(desc)}</p></header>`;
const section=(title,body)=>`<section class="qsection"><h2>${esc(title)}</h2>${body}</section>`;
const select=(name,label,choices,value)=>`<label>${esc(label)}<select name="${name}">${choices.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
const num=(name,label,value,min,max,step=1)=>`<label>${esc(label)}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`;
const metrics=items=>`<dl class="qmetrics">${items.map(([key,x])=>`<div><dt>${esc(key)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>`;
function table(headers,rows){
  return `<div class="qscroll" tabindex="0" role="region" aria-label="${esc(headers[0])} table"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function chart(series,caption,format=x=>fmt(x),ticks=[]){
  const values=series.flatMap(a=>a.points).filter(Number.isFinite),lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
  const left=75,top=18,height=135,width=570,colors=['var(--ice)','var(--peach)','var(--lav)'];
  const paths=series.map(({points},k)=>{
    let drawing=false;
    const path=points.map((v,i)=>{
      if(!Number.isFinite(v)){drawing=false;return '';}
      const cmd=drawing?'L':'M';drawing=true;
      return `${cmd}${(left+i*width/Math.max(1,points.length-1)).toFixed(2)},${(top+height-(v-lo)/span*height).toFixed(2)}`;
    }).join(' ');
    return `<path d="${path}" fill="none" stroke="${colors[k]}" stroke-width="2.2" ${k===1?'stroke-dasharray="6 3"':''}/>`;
  }).join('');
  const labels=[lo,(lo+hi)/2,hi].map((v,i)=>`<line x1="${left}" x2="650" y1="${top+height-i*height/2}" y2="${top+height-i*height/2}" stroke="currentColor" opacity=".2"/><text x="2" y="${top+height-i*height/2+4}" fill="currentColor">${esc(format(v))}</text>`).join('');
  return `<figure><svg role="img" aria-label="${esc(caption)}" viewBox="0 0 665 183" style="font:13px monospace">${labels}${paths}<text x="${left}" y="178" fill="currentColor">${esc(ticks[0]??'Start')}</text><text x="645" y="178" text-anchor="end" fill="currentColor">${esc(ticks[1]??'End')}</text></svg><figcaption>${esc(caption)}</figcaption></figure>`;
}
function reliability(bins){
  const circles=bins.map(([count,confidence,accuracy])=>
    `<circle cx="${45+210*confidence}" cy="${220-200*accuracy}" r="${3+Math.log10(count+1)}" fill="var(--brass)" stroke="currentColor"><title>${count} observations · confidence ${pct(confidence)} · accuracy ${pct(accuracy)}</title></circle>`).join('');
  return `<figure><svg role="img" aria-label="Reliability of top-class probabilities" viewBox="0 0 280 268"><path d="M45 20V220H255 M45 220L255 20" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>${circles}<g fill="currentColor" font-size="13"><text x="15" y="25">1.0</text><text x="15" y="225">0</text><text x="113" y="252">Confidence</text><text x="250" y="238">1.0</text></g></svg><figcaption>Each dot is a nonempty confidence bin. Height gives observed accuracy. The diagonal is perfect calibration.</figcaption></figure>`;
}
function errorsHistogram({counts,edges}){
  const peak=Math.max(...counts,1),width=475/counts.length;
  const bars=counts.map((n,i)=>`<rect x="${50+i*width}" y="${150-125*n/peak}" width="${width-2}" height="${125*n/peak}" fill="var(--bid)"><title>${fmt(edges[i])} to ${fmt(edges[i+1])}: ${n} observations</title></rect>`).join('');
  return `<figure><svg viewBox="0 0 550 185" role="img" aria-label="Histogram of all held-out forecast errors"><path d="M45 20V150H530" fill="none" stroke="currentColor"/>${bars}<g fill="currentColor" font-size="13"><text x="2" y="28">${peak}</text><text x="48" y="173">${fmt(edges[0])}</text><text x="525" text-anchor="end" y="173">${fmt(edges.at(-1))}</text></g></svg><figcaption>Forecast minus observed target, all ${counts.reduce((a,b)=>a+b,0)} test observations. Bar height is the count in each equal-width bin.</figcaption></figure>`+
    '<details><summary>Inspect error-bin counts</summary>'+table(['Lower edge','Upper edge','Count'],counts.map((v,i)=>[fmt(edges[i],3),fmt(edges[i+1],3),v]))+'</details>';
}
function forms(root,update){
  function refresh(){
    const error=root.querySelector('.qerrors');
    if(!root.querySelector('form')?.checkValidity()){if(error)error.textContent='Enter values within the displayed limits.';return;}
    try{if(error)error.textContent='';update(Object.fromEntries(new FormData(root.querySelector('form'))));}
    catch(e){if(error)error.textContent=e.message;}
  }
  root.querySelector('form').addEventListener('input',refresh);
  root.querySelector('form').addEventListener('submit',e=>{e.preventDefault();refresh();});
  refresh();
}
function research(root,results,fi){
  const tracks=['Synthetic mid-price direction','Daily EUR/USD return','EUR/USD realized volatility','FI-2010 mid-price direction'];
  const folds=['First walk-forward','Second walk-forward','Final holdout'];
  root.innerHTML=head('Recorded experiments','Quant Studio','Read a forecast alongside the information its model could see at decision time.')+
    `<form class="qtoolbar">${select('track','Dataset and target',tracks,tracks[0])}${select('fold','Evaluation period',folds,folds[2])}<label>Inspect model<select name="model"></select></label></form><p class="qerrors" role="status"></p><div class="qresults"></div>`+
    section('Depth imbalance',`<div class="qtoolbar">${num('bid','Bid quantity',120,0,1000000)}${num('ask','Ask quantity',70,0,1000000)}<output class="qvalue" aria-live="polite"></output></div><p>At the best bid and ask, subtract ask size from bid size and divide by their sum. Positive values indicate more displayed bid quantity.</p>`);
  const bid=root.querySelector('[name=bid]'),ask=root.querySelector('[name=ask]'),out=root.querySelector('output');
  function calc(){const b=bid.valueAsNumber,a=ask.valueAsNumber;out.textContent=b>=0&&a>=0&&b+a?'Imbalance '+fmt((b-a)/(b+a),3):'Undefined for empty or invalid depth';}
  bid.oninput=ask.oninput=calc;calc();
  let key='';
  forms(root,({track,fold,model})=>{
    const useFi=track===tracks[3], f=folds.indexOf(fold), micro=track===tracks[0]||useFi;
    const foldControl=root.querySelector('[name=fold]');
    foldControl.parentElement.hidden=useFi;
    const entry=useFi?{models:fi.models,n:fi.nTest,train:['day 1'],test:['day 2']}:(micro?results.micro[f]:results.daily[f]);
    const models=micro?entry.models:entry.models[track===tracks[1]?'return':'volatility'];
    const names=Object.keys(models);
    if(key!==track){
      key=track;model=micro?'Logistic regression':'Linear regression';
      root.querySelector('[name=model]').innerHTML=names.map(n=>`<option ${n===model?'selected':''}>${esc(n)}</option>`).join('');
    }
    const m=models[model],samples=m.predictionSample;
    const desc=useFi?'FI-2010 • auction-inclusive fold 1 • next snapshot mid-price direction, compatible quote moves only':micro?'Synthetic, event time • next mid-price tick direction • seed 1579':
      'Federal Reserve Board H.10 EUR/USD • '+(track===tracks[1]?'next observed log return, basis points':'next five observed returns, annualized RMS in percentage points');
    const measure=micro?metrics([['Macro F1',fmt(m.macroF1,3)],['Accuracy',pct(m.accuracy)],['Brier score',fmt(m.brier,3)]]):metrics([['Mean absolute error',fmt(m.MAE,3)],['Root mean square error',fmt(m.RMSE,3)],['Test observations',entry.n]]);
    const comparison=micro?table(['Classifier','Macro F1','Accuracy','Brier'],names.map(n=>[n,fmt(models[n].macroF1,3),pct(models[n].accuracy),fmt(models[n].brier,3)])):table(['Forecaster','MAE','RMSE'],names.map(n=>[n,fmt(models[n].MAE,3),fmt(models[n].RMSE,3)]));
    const panel=micro?(useFi?'':chart([{points:samples.map(r=>r[4])}],'Model probability of an uptick over the first 32 evaluation events.',x=>pct(x,0),[samples[0][0],samples.at(-1)[0]]))+
      reliability(m.calibration)+'<div class="qgrid"><div><h3>Confusion matrix</h3>'+table(['Actual / predicted','Down','Flat','Up'],m.confusion.map((r,i)=>[['Down','Flat','Up'][i],...r]))+'</div><div><h3>Confidence calibration</h3>'+table(['Count','Mean confidence','Accuracy'],m.calibration.map(r=>[r[0],pct(r[1]),pct(r[2])]))+'</div></div>':
      chart([{points:samples.map(r=>r[1])},{points:samples.map(r=>r[2])}],'Observed target (solid) and recorded forecast (dashed), first 40 evaluation observations.',x=>fmt(x,1),[samples[0][0],samples.at(-1)[0]])+
      errorsHistogram(m.errorHistogram)+table(['Error percentile','5th','25th','Median','75th','95th'],[['Forecast − observed',...m.errorQuantiles.map(v=>fmt(v,3))]]);
    root.querySelector('.qresults').innerHTML=section(model,`<p class="qmeta">${esc(desc)}</p>${measure}${panel}`)+section('Model comparison',comparison+
      `<p class="qmeta">Train ${entry.train.join(' – ')} · Test ${entry.test.join(' – ')} · ${entry.n} observations · Research version ${results.version}</p><p>${useFi?'Features are signed quote changes through the decision snapshot. The target uses the following snapshot. Opposite-direction quote moves are excluded because feature-wise normalization conceals their net tick size. Unknown instrument boundaries and a single historical test day limit interpretation.':micro?'Each fold uses a training-only scaler and a purge between the training labels and test lookback. The generator embeds a relationship between depth and price changes. Scores measure recovery of that relationship.':'Each decision uses observations at least 14 calendar days old to allow for weekly publication. Five-observation targets are purged at fold boundaries. A frozen modern download cannot reproduce historical revisions.'}</p>`)+(useFi?`<p class="qmeta">${esc(fi.attribution)} <a href="${fi.source}">Dataset and license</a>. Upstream labeled matrices were transformed into forward targets. This study uses ${fi.nTrain.toLocaleString()} training observations.</p>`:'');
  });
}
function strategy(root,raw,signals){
  root.innerHTML=head('Historical benchmark experiment','Strategy Lab','Rerun a long-only EUR allocation against recorded daily reference rates. Inspect the decision, fill and account entry together.')+
    `<form class="qtoolbar">${select('method','Signal',['Momentum','Moving-average cross','Mean reversion','Buy and hold','Model score'],'Momentum')}${num('lookback','Lookback · fixes',12,3,120)}${num('fee','Fee · bps',2,0,100)}${num('halfSpread','Half-spread · bps',1,0,100)}${num('slippage','Slippage · bps',1,0,100)}${num('delay','Delay · fixes',1,1,20)}</form><p class="qerrors" role="status"></p><div class="qresults"></div>`;
  const bars=fxBars(raw,signals).filter(b=>b.date>='2023');
  forms(root,values=>{
    const opts=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k==='method'?v:Number(v)])),r=backtest(bars,opts);
    const results=root.querySelector('.qresults');
    const model=values.method==='Model score'?signals.models[Number(values.delay)-1]:null;
    root.querySelector('[name=lookback]').parentElement.hidden=!!model;
    const audit=model?`<p class="qnotice">Recorded OLS forecast in basis points. The fitted target starts at the modeled execution fix and ends one fix later. This ${model.delay}-fix delay model trained on ${model.trainRows} observations; its last training return ended ${model.lastTrainTarget}. Out-of-sample target RMSE ${fmt(model.rmseBp)} bp; zero-return RMSE ${fmt(model.walkRmseBp)} bp. Positive predictions target 2,000 EUR; other predictions target cash.</p>`:'';
    results.innerHTML=section('Account equity',audit+metrics([['Net return',pct(r.net)],['Maximum drawdown',pct(r.maxDD)],['Final equity · USD',fmt(r.end.equity)]])+
      chart([{points:r.curve.map(x=>x.equity)}],'Mark-to-market USD account equity after modeled costs.',x=>fmt(x,0),[r.curve[0].date,r.curve.at(-1).date])+
      table(['Gross return¹','Annualized return','Annualized volatility','Sharpe','Sortino','EUR buy-and-hold²'],[[pct(r.gross),pct(r.annualReturn),pct(r.annualVol),fmt(r.sharpe),fmt(r.sortino),pct(r.benchmark)]])+
      '<p class="qmeta">¹ Same fills before modeled fees and price concessions. ² Fully invested, cost-free benchmark. Strategy starts with USD 10,000 and targets up to EUR 2,000. Each fix can fill at most EUR 600. Annualization uses 252 observations and zero cash interest.</p>')+
      section('Strategy autopsy',r.trades.length?`<label>Inspect a transaction<select name="trade">${r.trades.map((t,i)=>`<option value="${i}">${t.fillDate} · ${t.quantity>0?'Buy':'Sell'} ${Math.abs(t.quantity)} EUR</option>`).join('')}</select></label><div class="qtrade"></div>`:'<p>This configuration produced no fills.</p>')+
      section('Execution assumptions',metrics([['Fill rate',pct(r.fillRate)],['Commission · USD',fmt(r.end.fees)],['Spread and slippage · USD',fmt(r.spreadSlip)]])+
      '<p>Reference rates are indicative, execution prices and available size are modeled. Signals use fixes at least 14 calendar days old. The selected delay applies after that decision. Each target is reissued at most once per observation. Residuals expire. The ledger uses average cost, integer USD millionths and long-only cash financing.</p>');
    const picker=results.querySelector('[name=trade]');
    if(picker){
      const inspect=()=>{const tr=r.trades[Number(picker.value)],next=r.curve.find(x=>x.date>tr.fillDate);
        results.querySelector('.qtrade').innerHTML=table(['Ledger field','Value'],[['Strategy',values.method+' v1'],['Latest available fix',tr.available],['Decision date',tr.decision],['Decision signal'+(model?' · forecast bp':''),fmt(tr.signal,6)],['Target / requested change',tr.target+' / '+tr.requested+' EUR'],['Fill',tr.quantity+' EUR at '+fmt(tr.price,6)+' USD'],['Fee',fmt(tr.fee,4)+' USD'],['Resulting cash / units',fmt(tr.cash)+' USD / '+tr.shares+' EUR'],['Equity at fill',fmt(tr.equity)+' USD'],['Subsequent marked equity',next?next.date+' · '+fmt(next.equity)+' USD':'End of sample']]);};
      picker.onchange=inspect;inspect();
    }
  });
  const arena=document.createElement('div');
  arena.innerHTML=section('Trade against the exchange',`<p>Replay 120 seeded quote updates through an independent C++ matching session. Choose static depth or event-based order flow. The latter measures price-aware changes in top-level supply, divided by total depth across both snapshots. A long-only strategy reads this signal, then sends a market order after the next quote update. Every ledger entry carries the matching event and counterparty order ID.</p><form class="qtoolbar">${select('method','Exchange signal',['Book imbalance','Order flow imbalance'],'Book imbalance')}${num('seed','Random seed',42,1,1000000000)}${num('limit','Position cap · shares',40,1,80)}${num('threshold','Imbalance threshold',.18,0,1,.01)}${num('fee','Commission · bps',2,0,100)}<button type="submit">Run exchange strategy</button></form><div class="qsim" aria-live="polite"></div>`);
  root.append(arena);
  const config=arena.querySelector('form'),output=arena.querySelector('.qsim');
  config.onsubmit=e=>{
    e.preventDefault();
    if(!config.reportValidity())return;
    const button=config.querySelector('button');button.disabled=true;output.textContent='Running the C++ exchange…';
    const worker=new Worker(new URL('./strategy-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      worker.terminate();button.disabled=false;
      if(data.error){output.textContent=data.error;return;}
      const r=data.value;
      output.innerHTML=metrics([['Engine commands',r.commands],['Executions',r.trades.length],['End equity · USD',fmt(r.end.equity)],['Share fill rate',pct(r.executions/r.requests)]])+
        chart([{points:r.curve}],'Account value after each synthetic quote and any resulting actual engine fills.',x=>fmt(x,1),[1,120])+
        '<details><summary>Inspect the fill ledger</summary>'+table(['Decision / fill step','Order / maker','Event','Shares','Price','Equity'],r.trades.map(t=>[t.decision+' / '+t.event,t.order+' / '+t.resting,t.sequence,t.quantity,fmt(t.price),fmt(t.equity)]))+'</details>';
    };
    worker.onerror=()=>{worker.terminate();button.disabled=false;output.textContent='Exchange worker could not run.';};
    worker.postMessage(Object.fromEntries(Array.from(new FormData(config),([k,v])=>[k,k==='method'?v:Number(v)])));
  };
}
const templates={
  'Long call':[['call',0,1]],'Short call':[['call',0,-1]],'Long put':[['put',0,1]],'Short put':[['put',0,-1]],
  'Bull call spread':[['call',0,1],['call',10,-1]],'Long straddle':[['put',0,1],['call',0,1]],
  'Long strangle':[['put',-5,1],['call',5,1]],'Iron condor':[['put',-15,1],['put',-5,-1],['call',5,-1],['call',15,1]],
  'Long futures':[['future',0,1]],'Call calendar':[['call',0,-1],['call',0,1]]
};
function surface(o,rotation,mode,scale,tenor,skew,mask,strike){
  const strikes=moneyness,{nodes:vols,faces}=surfaceData(o.v,skew,mask);
  const angle=rotation*Math.PI/180, co=Math.cos(angle),si=Math.sin(angle);
  function point(i,j){
    const x=(i-3)/3,y=(j-2.5)/2.5,z=(vols[j][i]-o.v)*1100;
    return [320+scale*165*(co*x-si*y),166+scale*(43*(si*x+co*y)-z)];
  }
  const all=vols.flat().filter(Number.isFinite),low=Math.min(...all),range=Math.max(...all)-low||1;
  const selected=vols[tenors.indexOf(tenor)][strikes.indexOf(strike)];
  const inspection=metrics([['Selected strike / spot',fmt(strike,2)],['Tenor · years',fmt(tenor,2)],['Model volatility',selected===null?'Missing':pct(selected)]]);
  const heat='<div class="qscroll" tabindex="0" role="region" aria-label="Volatility heatmap"><table><thead><tr><th scope="col">Years / K÷S</th>'+strikes.map(k=>`<th scope="col">${fmt(k,2)}</th>`).join('')+'</tr></thead><tbody>'+vols.map((row,j)=>'<tr><th scope="row">'+fmt(tenors[j],2)+'</th>'+row.map((v,i)=>`<td style="background:color-mix(in srgb,var(--brass) ${v===null?0:12+38*(v-low)/range}%,transparent)"><button type="button" class="qnode" data-tenor="${tenors[j]}" data-strike="${strikes[i]}" aria-label="Inspect ${tenors[j]} year, moneyness ${strikes[i]}">${v===null?'Missing':pct(v)}</button></td>`).join('')+'</tr>').join('')+'</tbody></table></div>';
  const slice=vols[tenors.indexOf(tenor)];
  const sliceChart=chart([{points:slice},{points:strikes.map(()=>o.v)}],`Maturity slice at ${tenor} years (solid), against flat input volatility (dashed). Missing nodes leave a gap.`,x=>pct(x,1),['K/S 0.75','K/S 1.25']);
  if(mode==='Heatmap')return inspection+heat+sliceChart;
  const mesh=faces.map(({i,j,corners})=>{
    const x=(i-2.5)/3,y=(j-2)/2.5;
    return {depth:si*x+co*y,vol:vols[j][i],xy:corners.map(([x,y])=>point(x,y).join(',')).join(' ')};
  }).sort((a,b)=>a.depth-b.depth).map(c=>`<polygon points="${c.xy}" fill="color-mix(in srgb,var(--ice) ${Math.min(95,Math.max(5,50+(c.vol-o.v)*400))}%,var(--lav))" stroke="currentColor" stroke-width="1.1"/>`).join('');
  const dots=vols.map((row,j)=>row.map((v,i)=>{
    if(v===null)return '';
    const [x,y]=point(i,j),chosen=tenors[j]===tenor&&strikes[i]===strike;
    return `<circle cx="${x}" cy="${y}" r="${chosen?5:3}" fill="${chosen?'var(--brass)':'var(--ink)'}" data-tenor="${tenors[j]}" data-strike="${strikes[i]}"><title>${tenors[j]} y · K/S ${strikes[i]} · ${pct(v)}</title></circle>`;
  }).join('')).join('');
  return inspection+`<figure><svg viewBox="0 0 640 285" role="img" aria-label="Projected synthetic volatility surface over moneyness and tenor">${mesh}${dots}<text x="20" y="272" fill="currentColor">K / S · 0.75–1.25</text><text x="620" y="272" text-anchor="end" fill="currentColor">Tenor · 0.08–1 year</text></svg><figcaption>Each marker is an available synthetic model node. A missing node removes every face that touches it.</figcaption></figure><details><summary>Inspect exact surface points</summary>${heat}</details>`+sliceChart;
}
function derivatives(root){
  root.innerHTML=head('Mathematical finance','Derivatives Studio','Price a contract, inspect its sensitivities and follow the same assumptions into a portfolio payoff.')+
    `<form><div class="qtoolbar">${select('kind','European contract',['call','put'],'call')}${num('spot','Underlying · USD',100,1,10000,.01)}${num('strike','Strike · USD',100,20,10000,.01)}${num('days','Days to maturity',365,0,3650)}${num('vol','Volatility · %',20,0,200,.1)}${num('rate','Rate · %',5,-10,30,.1)}${num('yield','Yield · %',0,-10,30,.1)}</div><div class="qtoolbar">${select('contract','Monte Carlo payoff',['european','asian','up-and-out'],'asian')}${num('barrier','Upper barrier · USD',130,.01,100000,.01)}${num('quote','IV quote · USD',10.45,0,10000,.01)}${select('spread','Position',Object.keys(templates),'Bull call spread')}<span class="qcalendar-controls" hidden>${num('extraDays','Far leg · extra days',90,1,3650)}${num('calendarSpot','Spot at near expiry',100,0,10000,.01)}</span></div><div class="qtoolbar">${select('view','Volatility surface',['Mesh','Heatmap'],'Mesh')}${num('rotation','Rotation · degrees',34,-180,180,1)}${num('zoom','Zoom · ×',1,.4,1.1,.1)}${num('skew','Smile skew',-.14,-.5,.5,.01)}${select('tenor','Inspect tenor · years',tenors.map(String),'0.5')}${select('node','Inspect strike / spot',moneyness.map(String),'1')}${select('mask','Node availability',['Complete grid','Missing central quote','Missing long-dated wing'],'Complete grid')}</div></form><p class="qerrors" role="status"></p><div class="qresults"></div>`;
  forms(root,values=>{
    const o={s:+values.spot,k:+values.strike,t:+values.days/365,r:+values.rate/100,q:+values.yield/100,v:+values.vol/100,kind:values.kind};
    const model=bsm(o), mc=monteCarlo(o,values.contract,1000,32,42,+values.barrier);
    let iv;
    try{iv=pct(impliedVol(o,+values.quote));}catch{iv='Outside solver domain';}
    function treePrice(american){try{return fmt(tree(o,256,american),4);}catch{return 'Outside tree domain';}}
    const isCalendar=values.spread==='Call calendar';
    root.querySelector('.qcalendar-controls').hidden=!isCalendar;
    const calendar=isCalendar?calendarPosition(o,+values.extraDays/365,+values.calendarSpot):null;
    const legs=templates[values.spread].map(([kind,offset,units])=>{
      const k=kind==='future'?futures(o):o.k+offset,premium=kind==='future'?0:bsm({...o,k,kind}).price;
      return {kind,k,units,premium};
    });
    const aggregate={delta:0,gamma:0,theta:0,vega:0,rho:0};
    for(const l of legs){
      const g=l.kind==='future'?{delta:Math.exp((o.r-o.q)*o.t),gamma:0,vega:0,theta:-(o.r-o.q)*futures(o),rho:o.t*futures(o)}:bsm({...o,k:l.k,kind:l.kind});
      for(const k in aggregate)aggregate[k]=g[k]===null?NaN:aggregate[k]+100*l.units*g[k];
    }
    const limits=payoffLimits(legs),xs=Array.from({length:101},(_,i)=>Math.max(0,o.k*.4+i*o.k*.012));
    const payoffText=x=>x===Infinity?'Unbounded upside':x===-Infinity?'Unbounded loss':fmt(x);
    let position;
    if(calendar){
      const nearPnl=xs.map(s=>calendarPosition(o,+values.extraDays/365,s).pnl);
      position=chart([{points:nearPnl}],'USD P&L at short expiry under constant input volatility. One far call repriced with residual time; one near call settled at intrinsic.',x=>fmt(x,0),[fmt(xs[0]),fmt(xs.at(-1))])+
        table(['Leg','Contracts','Days at inception','Premium / unit'],[['Near call',-1,values.days,fmt(calendar.nearPremium,4)],['Far call',1,Number(values.days)+Number(values.extraDays),fmt(calendar.farPremium,4)]])+
        metrics([['Far call value / unit',fmt(calendar.farValue,4)],['Short settlement / unit',fmt(calendar.shortSettlement,4)],['Residual over intrinsic / unit',fmt(calendar.residualTimeValue,4)],['Scenario P&L · USD',fmt(calendar.pnl)]])+
        table(['Net initial debit · USD','Lower P&L '+(calendar.lowerExact?'limit':'bound'),'Upper P&L limit'],[[fmt(100*calendar.debit),payoffText(calendar.min),payoffText(calendar.max)]])+
        '<p>The short call settles at the scenario spot. The long call retains '+values.extraDays+' calendar days. Premiums are paid at inception with zero financing. Tail bounds use the constant rate, yield and volatility assumptions. European call value minus intrinsic can be negative under carry.</p>'+
        table(['Portfolio delta','Gamma','Theta / year','Vega / 1.00 vol','Rho / 1.00 rate'],[Object.values(calendar.greeks).map(x=>fmt(x,3))]);
    }
    const pnl=chart([{points:xs.map(s=>payoff(legs,s))}],'Net expiration P&L in USD, using model premiums and a multiplier of 100.',x=>fmt(x,0),[fmt(xs[0]),fmt(xs.at(-1))]);
    root.querySelector('.qresults').innerHTML=section('Theoretical value',metrics([['European · USD/unit',fmt(model.price,4)],['American tree · USD/unit',treePrice(true)],['Implied volatility',iv]])+
      table(['Delta','Gamma','Theta / year','Vega / 1.00 vol','Rho / 1.00 rate'],[[model.delta,model.gamma,model.theta,model.vega,model.rho].map(x=>fmt(x,5))])+
      `<p>European tree, 256 steps: ${treePrice(false)} USD. Carry-implied futures price: ${fmt(futures(o),4)} USD. Constant volatility, continuously compounded rates and dividend yield. Price at expiry equals intrinsic value.</p>`)+
      section('Path-dependent valuation',metrics([['Monte Carlo · USD/unit',fmt(mc.price,4)],['Standard error',fmt(mc.se,4)],['Paths',fmt(mc.paths,0)]])+
      `<p class="qmeta">Approximate 95% interval [${fmt(mc.low,4)}, ${fmt(mc.high,4)}] · seed 42 · 32 equally spaced monitoring dates · independent antithetic pair means.</p><p>Asian contracts use the arithmetic average of the 32 post-inception fixings. The upper knockout includes inception and each fixing. Crossings between fixings are unobserved.</p>`)+
      section(values.spread,position??(pnl+table(['Leg','Contracts','Strike / delivery','Premium per unit'],legs.map(l=>[l.kind,l.units,fmt(l.k),fmt(l.premium,4)]))+
      metrics([['Break-even spot',limits.roots.map(x=>fmt(x)).join(', ')||'—'],['Minimum P&L · USD',payoffText(limits.min)],['Maximum P&L · USD',payoffText(limits.max)]])+
      table(['Portfolio delta','Gamma','Theta / year','Vega / 1.00 vol','Rho / 1.00 rate'],[Object.values(aggregate).map(x=>fmt(x,3))])))+
      section('Volatility surface',surface(o,+values.rotation,values.view,+values.zoom,+values.tenor,+values.skew,values.mask,+values.node)+
      '<p>Hypothetical smile and term structure. Available nodes use an explicit formula. Masked observations remain missing in the mesh, heatmap and slice. The surface has no calibrated quotes, extrapolation or arbitrage guarantee.</p>');
  });
  root.addEventListener('click',e=>{
    const node=e.target.closest('[data-tenor][data-strike]');if(!node)return;
    const tenor=root.querySelector('[name=tenor]'),strike=root.querySelector('[name=node]');
    tenor.value=node.dataset.tenor;strike.value=node.dataset.strike;
    strike.dispatchEvent(new Event('input',{bubbles:true}));strike.focus();
  });
}
function riskOffice(root,eur,gbp){
  const rows=pairedFixes(eur,gbp);
  root.innerHTML=head('Portfolio stress testing','Risk Office','Reprice EUR and GBP holdings with a European EUR call and USD cash. Historical scenarios preserve the two currencies’ observed joint moves.')+
    `<form class="qtoolbar">${num('cash','USD cash',10000,1,1000000)}${num('units','EUR held',2000,0,10000)}${num('gbp','GBP held',1200,0,10000)}${num('calls','Call contracts · ×100 EUR',2,0,100)}${num('price','EUR spot shock · %',-8,-80,100,.1)}${num('gbpShock','GBP spot shock · %',-4,-80,100,.1)}${num('vol','Vol shock · points',5,-14,100,.1)}${num('rate','Rate shock · points',1,-10,20,.1)}${num('concentration','Max currency weight · %',35,0,100,.1)}${num('varLimit','Max one-fix VaR · %',1,0,100,.1)}</form><p class="qerrors" role="status"></p><div class="qresults"></div>`;
  forms(root,v=>{
    const cash=+v.cash,units=+v.units,sterling=+v.gbp,n=+v.calls*100;
    const p=portfolioRisk(rows,{cash,eurUnits:units,gbpUnits:sterling,calls:n/100,concentrationLimit:+v.concentration/100,lossLimit:+v.varLimit/100});
    const {value:start,stats:m,values,g}=p,stressed=p.scenario(+v.price,+v.gbpShock,+v.vol,+v.rate);
    const scenarios=[['User scenario',+v.price,+v.gbpShock,+v.vol,+v.rate],['EUR only',-10,0,0,0],['GBP only',0,-10,0,0],['Joint FX decline',-10,-7,0,0],['Volatility jump',0,0,10,0],['Rate rise',0,0,0,2]];
    root.querySelector('.qresults').innerHTML=section('Portfolio exposure',metrics([['Value · USD',fmt(start)],['Cash allocation',pct(cash/start)],['Gross invested · USD',fmt(start-cash)]])+
      table(['Position','Mark · USD','Value · USD','% of equity'],[['USD cash','1.0000',fmt(cash),pct(cash/start)],['EUR spot',fmt(p.last.eur,4),fmt(values[0]),pct(values[0]/start)],['EUR call, 0.5 years',fmt(g.price,4),fmt(values[1]),pct(values[1]/start)],['GBP spot',fmt(p.last.gbp,4),fmt(values[2]),pct(values[2]/start)]])+
      `<p class="qmeta">Joint spot date ${p.last.date} · K 1.05 USD/EUR · σ 15% · USD rate 3% · EUR yield 2%. Long positions make gross and net marked invested value equal. GBP delta is ${fmt(p.deltaGbp,0)} units.</p>`)+
      section('Research limits',table(['Constraint','Observed','Limit','Result'],[['Largest currency allocation',pct(Math.max(...p.concentration)),v.concentration+'%',p.flags[0]?'Exceeds limit':'Within limit'],['Historical one-fix VaR / equity',pct(m.historicalVaR),v.varLimit+'%',p.flags[1]?'Exceeds limit':'Within limit']])+
        '<p>Currency allocation combines the marked holdings in each foreign currency and divides by total USD equity. Limits evaluate this scenario locally. Sector categories do not apply to the currencies.</p>')+
      section('One-observation loss',metrics([['Historical VaR · USD',fmt(start*m.historicalVaR)],['Expected shortfall · USD',fmt(start*m.expectedShortfall)],['Normal VaR · USD',fmt(start*m.parametricVaR)]])+
      `<p>Apply each of ${p.changes} paired historical changes to the fixed holdings at the sample endpoint. Missing currency dates are excluded before returns are computed. Reprice the call at fixed maturity and volatility. VaR uses a one-sided 95% threshold. Expected shortfall averages the worst 5% of sampled returns. Annualized scenario volatility is ${pct(m.annualVol)}. Drawdown of constant-parameter historical marks is ${pct(p.drawdown)}. Losses can exceed every scenario shown.</p>`)+
      section('Shock analysis',metrics([['User scenario P&L · USD',fmt(stressed)],['Scenario value · USD',fmt(start+stressed)]])+
      table(['Scenario','EUR / GBP change (%)','Vol / rate change (points)','Repriced P&L · USD'],scenarios.map(([label,e,b,v,r])=>[label,e+' / '+b,v+' / '+r,fmt(p.scenario(e,b,v,r))]))+
      table(['EUR delta · units','EUR gamma','Theta / year','Vega / unit','USD rate rho / unit'],[[p.deltaEur,n*g.gamma,n*g.theta,n*g.vega,n*g.rho].map(v=>fmt(v,3))]));
  });
}
export async function renderQuant(root,route){
  if(!document.querySelector('[data-orderflow-quant-style]')){
    const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('quant.css',import.meta.url);link.dataset.orderflowQuantStyle='';document.head.append(link);
  }
  const page=document.createElement('article');page.className='qstudio';
  root.replaceChildren(page);
  try{
    if(route==='derivatives')return derivatives(page);
    page.textContent='Loading research observations…';
    if(route==='quant'){
      const [studies,fi]=await Promise.all([data('studies.json'),data('fi-study.json')]);research(page,studies,fi);
    }else if(route==='risk'){
      const [eur,gbp]=await Promise.all([data('fx.json'),data('gbp.json')]);riskOffice(page,eur,gbp);
    }else if(route==='strategy'){
      const [rows,signals]=await Promise.all([data('fx.json'),data('signals.json')]);strategy(page,rows,signals);
    }else throw Error('Unknown quantitative laboratory');
    addV2(page,route,{data,table,select,metrics,fmt,pct,chart});
  } catch(e){page.textContent=e.message;}
}
