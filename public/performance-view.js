const sheetURL = new URL('./performance-view.css', import.meta.url);
const dataURL = new URL('./data/performance.json', import.meta.url);
const repo = 'https://github.com/medhanshxverma/orderflow';
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits:2});
const smallNumber = new Intl.NumberFormat('en-US', {maximumSignificantDigits:4});
const svgNS = 'http://www.w3.org/2000/svg';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function mark(tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [k,v] of Object.entries(attributes)) node.setAttribute(k, v);
  return node;
}

function median(values) {
  const v = [...values].sort((a,b)=>a-b);
  const n = v.length;
  return (v[(n-1)>>1]+v[n>>1])/2;
}

function displayed(value, relative, short=false) {
  if (relative) return number.format(value)+'×';
  if (short && value >= 1e6) return smallNumber.format(value/1e6)+'M';
  if (short && value >= 1e4) return smallNumber.format(value/1e3)+'k';
  return number.format(value);
}

function fillSelect(select, options, index=0) {
  select.replaceChildren(...options.map((label,i)=>{
    const option=el('option',label);
    option.value=String(i);
    return option;
  }));
  select.selectedIndex=index;
}

function addRow(tableSection, values, header=false) {
  const tr=el('tr');
  for (const [i,value] of values.entries()) {
    const cell=el(header || i===0 ? 'th' : 'td', value);
    if (cell.tagName === 'TH') cell.scope=header?'col':'row';
    tr.append(cell);
  }
  tableSection.append(tr);
}

function drawChart(parent, series, unit, relative, denominator) {
  const transform = value => relative ? value / denominator : value;
  const summaries=series.map(([name,values])=>({name,
    low:transform(Math.min(...values)),mid:transform(median(values)),high:transform(Math.max(...values))}));
  const maxObserved=Math.max(...summaries.map(s=>s.high));
  const max=maxObserved>0 ? maxObserved*1.045 : 1;
  const toX=value=>3+594*value/max;
  const drawing=el('div',undefined,'perf-chart');
  drawing.setAttribute('aria-hidden','true');
  for (const s of summaries) {
    const row=el('div',undefined,'perf-chart-row');
    const label=el('span',s.name,'perf-series-name');
    const value=el('span',displayed(s.mid,relative,true)+(relative?'':' '+unit),'perf-stat');
    const svg=mark('svg',{viewBox:'0 0 600 22',preserveAspectRatio:'none',focusable:'false'});
    svg.append(mark('line',{x1:3,x2:597,y1:11,y2:11,class:'perf-track'}),
      mark('line',{x1:3,x2:toX(s.mid),y1:11,y2:11,class:'perf-bar'}),
      mark('line',{x1:toX(s.low),x2:toX(s.high),y1:11,y2:11,class:'perf-whisker'}));
    if(s.high!==s.low) for(const endpoint of [s.low,s.high])
      svg.append(mark('line',{x1:toX(endpoint),x2:toX(endpoint),y1:6,y2:16,class:'perf-whisker'}));
    svg.append(mark('line',{x1:toX(s.mid),x2:toX(s.mid),y1:2,y2:20,class:'perf-med'}));
    row.append(label,value,svg);drawing.append(row);
  }
  const axis=el('div',undefined,'perf-axis');
  axis.append(el('span','0'),el('span',displayed(max,relative,true)+(relative?'':' '+unit)));
  drawing.append(axis);parent.replaceChildren(drawing);
}

function requestFailure(root, retry, message) {
  const wrapper=el('div',undefined,'notice');
  const label=el('p',message);
  label.setAttribute('role','status');
  const button=el('button','Retry performance data');
  button.type='button';button.onclick=retry;
  wrapper.append(label,button);root.replaceChildren(wrapper);
}

export async function renderPerformance(root) {
  const wrapper=el('section',undefined,'of-perf');
  wrapper.setAttribute('aria-label','Performance measurements');
  wrapper.innerHTML=`<link rel="stylesheet" href="${sheetURL.href}">
    <div class="section-title"><h2>Beyond the matching loop.</h2></div>
    <p class="perf-deck">Measure what changes when an order passes through a price index, a replay file, or the browser-compatible engine.</p>
    <div class="panel stack perf-panel">
      <div class="perf-selects">
        <label>Measurement area<select data-for="section"></select></label>
        <label>Workload<select data-for="case"></select></label>
        <label>Metric<select data-for="metric"></select></label>
        <label>Chart scale<select data-for="scale"><option value="absolute">Absolute values</option><option value="relative">Relative to first series</option></select></label>
      </div>
      <p data-for="context" class="muted"></p>
      <figure><figcaption data-for="title"></figcaption><p data-for="caption" class="muted perf-caption"></p><div data-for="chart"></div></figure>
      <div class="scroll"><table data-for="summary"></table></div>
      <p data-for="note"></p>
      <details><summary data-for="trial-title">Inspect trials</summary><div class="scroll"><table data-for="trials"></table></div></details>
      <p data-for="host" class="muted"></p>
    </div>
    <div class="indexlinks"><a href="${repo}/blob/main/perf/README.md">Method and limits</a><a href="${repo}/blob/main/perf/measurements.json">Extended raw trials</a><a href="data/runtimes.json">Shared runtime trials</a><a href="data/performance.json" download>Download chart data</a></div>`;
  root.replaceChildren(wrapper);
  const get=key=>wrapper.querySelector('[data-for="'+key+'"]');
  const selectors=['section','case','metric','scale'].map(get);
  selectors.forEach(select=>select.disabled=true);
  const pending=el('p','Loading archived measurements…','muted');
  pending.setAttribute('role','status');get('chart').replaceChildren(pending);
  let data;
  try {
    const response=await fetch(dataURL);
    if(!response.ok) throw Error('Performance data unavailable.');
    data=await response.json();
    if(data.version!==1 || !data.sections?.length)throw Error('Unknown performance data format.');
  } catch {
    if(root.contains(wrapper))requestFailure(root,()=>renderPerformance(root),'Performance measurements could not be loaded.');
    return;
  }
  if(!root.contains(wrapper))return;
  const section=()=>data.sections[get('section').selectedIndex];
  const selectedCase=()=>section().cases[get('case').selectedIndex];

  function draw() {
    const choice=selectedCase().metrics[get('metric').selectedIndex];
    const denom=median(choice.series[0][1]);
    const scale=get('scale');
    scale.options[1].disabled=denom<=0;
    if(denom<=0)scale.value='absolute';
    const relative=scale.value==='relative';
    const fmt=(value)=>displayed(relative?value/denom:value,relative);
    const units=relative?'× first-series median':choice.unit;
    get('context').textContent=section().note;
    get('title').textContent=choice.label;
    const scaleText=relative?' Values are divided by the median for '+choice.series[0][0]+'.':'';
    const hasRange=choice.ids.length>1;
    get('caption').textContent=(hasRange?'The marker shows the median and the whiskers span all '+choice.ids.length+' measured runs.':'One instrumented run. The marker shows the recorded allocation total.')+scaleText;
    drawChart(get('chart'),choice.series,choice.unit,relative,denom);
    const summary=get('summary');summary.replaceChildren();
    const tableCaption=summary.createCaption();
    tableCaption.textContent=choice.label+' · '+units;tableCaption.className='sr';
    const summaryHead=summary.createTHead(), summaryBody=summary.createTBody();
    addRow(summaryHead, hasRange?['Configuration','Minimum','Median','Maximum']:['Configuration','Measured total'], true);
    for(const [name,values] of choice.series) {
      const cells=hasRange?[name,fmt(Math.min(...values)),fmt(median(values)),fmt(Math.max(...values))]:[name,fmt(values[0])];
      addRow(summaryBody,cells);
    }
    const trials=get('trials');trials.replaceChildren();
    const cap=trials.createCaption();cap.className='sr';cap.textContent='Observed values in '+choice.unit;
    addRow(trials.createTHead(),[choice.trial,...choice.series.map(([name])=>name)],true);
    const body=trials.createTBody();
    choice.ids.forEach((id,i)=>addRow(body,[String(id),...choice.series.map(([,values])=>number.format(values[i]))]));
    get('trial-title').textContent='Inspect '+(hasRange?'all '+choice.ids.length+' observations':'the allocation observation')+' · '+choice.unit;
    get('note').textContent=choice.note;
    get('host').textContent=data.host+' · '+data.compiler;
  }

  function updateCase() {
    const metrics=selectedCase().metrics;
    fillSelect(get('metric'),metrics.map(m=>m.label));
    get('metric').disabled=metrics.length===1;
    draw();
  }
  function updateSection() {
    const cases=section().cases;
    fillSelect(get('case'),cases.map(c=>c.label));
    get('case').disabled=cases.length===1;
    updateCase();
  }
  fillSelect(get('section'),data.sections.map(s=>s.label));
  selectors.forEach(select=>select.disabled=false);
  get('section').onchange=updateSection;
  get('case').onchange=updateCase;
  get('metric').onchange=draw;
  get('scale').onchange=draw;
  updateSection();
}
