const fixtureURL = new URL('./data/history.json', import.meta.url);
const styleURL = new URL('./history-view.css', import.meta.url);
const svgNS = 'http://www.w3.org/2000/svg';

function validate(tape) {
  if (tape.version !== 1 || typeof tape.synthetic !== 'boolean' ||
      !Number.isSafeInteger(tape.priceScale) || tape.priceScale < 1 ||
      typeof tape.instrument !== 'string' || typeof tape.source !== 'string' ||
      !Array.isArray(tape.frames) || !tape.frames.length || tape.frames.length > 4096) {
    throw new Error('Expected an OrderFlow v1 tape containing 1–4,096 snapshots.');
  }
  let last = -1;
  for (const [i, f] of tape.frames.entries()) {
    if (f.index !== i || !Number.isFinite(f.t) || f.t < 0 || f.t < last ||
        !['snapshot','add','execution','cancel','delete','hidden','cross','halt','replace','break','state'].includes(f.kind)) {
      throw new Error('Invalid event sequence or event type.');
    }
    last = f.t;
    for (const key of ['asks','bids']) {
      if (!Array.isArray(f[key]) || f[key].length > 50) throw new Error('Expected at most 50 levels per side.');
      let prev;
      for (const pair of f[key]) {
        if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(n => Number.isSafeInteger(n) && n > 0) ||
            (prev !== undefined && (key === 'asks' ? pair[0] <= prev : pair[0] >= prev))) throw new Error('Invalid price ladder.');
        prev = pair[0];
      }
    }
    if (f.trade != null && (!Number.isSafeInteger(f.trade.price) || !Number.isSafeInteger(f.trade.quantity) ||
        f.trade.price <= 0 || f.trade.quantity <= 0)) throw new Error('Invalid tape execution.');
  }
  return tape;
}

function svgEl(tag, attrs, val) {
  const el = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (val !== undefined) el.textContent = val;
  return el;
}

export async function renderHistory(root) {
  root.innerHTML = `<section class="of-replay"><link rel="stylesheet" href="${styleURL.href}">
    <header><p class="replay-label">Market replay</p><h1>Liquidity Landscape</h1>
    <p>Follow displayed shares through time. Select a price level to inspect the book at that instant.</p></header>
    <div class="replay-source" role="status">Loading replay…</div>
    <div class="replay-chart"><svg tabindex="0" role="img" aria-label="Depth heatmap. Use left and right arrows for time, up and down for price."></svg></div>
    <p class="replay-legend"><span>▧ Bids</span><span>▨ Asks</span><span>━ Mid-price</span><span>◇ Trade</span></p>
    <p class="replay-cell" aria-live="polite"></p>
    <div class="replay-controls"><button data-c="play">Play</button><button data-c="previous">Previous frame</button><button data-c="step">Next matching event</button>
      <label>Speed<select data-c="speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="4">4×</option></select></label>
      <label>Step through<select data-c="filter"><option value="">All events</option></select></label>
      <label>Chart window<select data-c="zoom"><option value="128">128 events</option><option value="64">64 events</option><option value="24">24 events</option></select></label><button data-c="backwin">Earlier window</button><button data-c="forwardwin">Later window</button></div>
    <label class="replay-range">Replay position<input type="range" data-c="seek" min="0" value="0" step="1"></label>
    <div class="replay-controls"><label>Elapsed seconds<input data-c="seconds" type="number" min="0" step="any" value="0"></label>
      <button data-c="goto">Seek time</button><button data-c="save">Bookmark event</button>
      <select aria-label="Saved bookmarks" data-c="marks"><option value="">Bookmarks</option></select><button data-c="fork">Fork this depth</button></div>
    <div class="replay-details"><div><h2>Event inspection</h2><dl data-c="event"></dl></div>
      <div><h2>Displayed depth</h2><table><thead><tr><th>Bid shares</th><th>Bid price</th><th>Ask price</th><th>Ask shares</th></tr></thead><tbody></tbody></table></div></div>
    <details><summary>Source and local import</summary><p data-c="method"></p>
      <label>Open local replay JSON<input type="file" accept=".json,application/json" data-c="file"></label>
      <p>Local tapes stay in this browser session. The repository's historical adapters export bounded replay files.</p></details>
    <p class="replay-error" role="status"></p></section>`;
  const panel = root.querySelector('.of-replay');
  const get = c => panel.querySelector('[data-c="'+c+'"]');
  const chart = panel.querySelector('svg');
  const controls = [...panel.querySelectorAll('button, select, input')].filter(el=>el !== get('file'));
  controls.forEach(el=>el.disabled=true);
  const err = panel.querySelector('.replay-error');
  let tape, index = 0, selectedPrice, timer, start, end, px, py, prices, xdom, ydom;
  const format = p => (p / tape.priceScale).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
  const seconds = ms => (ms/1000).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:6});
  const stop = () => { clearTimeout(timer); timer = undefined; get('play').textContent = 'Play'; };
  window.addEventListener('hashchange',stop,{once:true});

  function drawWindow() {
    const count = +get('zoom').value;
    start = Math.max(0,Math.min(Math.floor(index/count)*count, tape.frames.length-count));
    end = Math.min(tape.frames.length,start+count);
    const visible = tape.frames.slice(start,end);
    let maximum = 1;
    const priceSet = new Set();
    for (const frame of visible) {
      for (const [p,q] of [...frame.asks,...frame.bids]) { priceSet.add(p); maximum = Math.max(maximum,q); }
      if (frame.trade) priceSet.add(frame.trade.price);
    }
    prices = [...priceSet].sort((a,b)=>a-b);
    const left = 78, right = 940, top = 22, bottom = 282;
    const gridMin = prices[0] ?? 0, gridMax = prices.at(-1) ?? gridMin+1;
    ydom = [gridMin,gridMax];
    xdom = [visible[0].t,visible.at(-1).t];
    const span = xdom[1]-xdom[0];
    px = t => left + (right-left)*(span ? (t-xdom[0])/span : 0);
    py = p => bottom - (bottom-top)*(p-gridMin)/(gridMax-gridMin || 1);
    const steps = prices.slice(1).map((p,i)=>p-prices[i]);
    const minStep = steps.length ? Math.min(...steps) : 1;
    const cellH = Math.max(1,Math.min(17,Math.abs(py(gridMin+minStep)-py(gridMin))*.87));
    const fragment = document.createDocumentFragment();
    const grid = svgEl('g',{'aria-hidden':'true'}); fragment.append(grid);
    const rowGap = Math.max(1,Math.ceil(prices.length/7));
    prices.forEach((p,i)=>{
      if (i % rowGap === 0) {
        grid.append(svgEl('line',{x1:left,x2:right,y1:py(p),y2:py(p),class:'replay-grid'}));
        grid.append(svgEl('text',{x:left-9,y:py(p)+4,'text-anchor':'end'},format(p)));
      }
    });
    const mids = [], trades = [];
    visible.forEach((f,j)=>{
      const x = px(f.t), next = j+1 < visible.length ? px(visible[j+1].t) : right;
      for (const key of ['bids','asks']) for (const [p,q] of f[key]) {
        grid.append(svgEl('rect',{x,y:py(p)-cellH/2,width:Math.max(.8,next-x),height:cellH,
          class:'replay-'+key,opacity:(.15+.82*Math.sqrt(q/maximum)).toFixed(3)}));
      }
      if (f.bids.length && f.asks.length) {
        const y = py((f.bids[0][0]+f.asks[0][0])/2);
        mids.push('M'+x+','+y+'H'+next);
      }
      if (f.trade) trades.push([x,py(f.trade.price)]);
    });
    grid.append(svgEl('path',{d:mids.join(' '),class:'replay-mid'}));
    for (const [x,y] of trades) grid.append(svgEl('path',{d:'M'+x+','+(y-4)+'l4,4 -4,4 -4,-4z',class:'replay-trade'}));
    grid.append(svgEl('text',{x:left,y:312},seconds(xdom[0])+' s'));
    grid.append(svgEl('text',{x:right,y:312,'text-anchor':'end'},seconds(xdom[1])+' s'));
    grid.append(svgEl('line',{id:'replay-cursor',y1:top-10,y2:bottom+9,class:'replay-cursor'}));
    chart.setAttribute('viewBox','0 0 960 322'); chart.replaceChildren(fragment);
  }

  function show(n, redraw = false) {
    index = Math.max(0,Math.min(tape.frames.length-1,n));
    if (redraw || start === undefined || index < start || index >= end) drawWindow();
    const f = tape.frames[index];
    get('seek').value = index; get('seconds').value = seconds(f.t);
    const cursor = chart.querySelector('#replay-cursor');
    cursor.setAttribute('x1',px(f.t)); cursor.setAttribute('x2',px(f.t));
    const chosen = selectedPrice ?? f.bids[0]?.[0] ?? f.asks[0]?.[0];
    const bid = f.bids.find(([p])=>p===chosen)?.[1] ?? 0, ask = f.asks.find(([p])=>p===chosen)?.[1] ?? 0;
    const cell = panel.querySelector('.replay-cell');
    const observed = (rows,side) => tape.synthetic || rows.some(([p])=>p===chosen) ||
      (rows.length && (side==='bid' ? chosen>=rows.at(-1)[0] : chosen<=rows.at(-1)[0]));
    cell.textContent = chosen === undefined ? 'Empty displayed book.' :
      'At '+seconds(f.t)+' s · '+format(chosen)+' USD · Bid '+(observed(f.bids,'bid') ? bid+' shares' : 'outside supplied depth')+
      ' · Ask '+(observed(f.asks,'ask') ? ask+' shares' : 'outside supplied depth');
    const info = get('event'); info.replaceChildren();
    const fields = [['Event',String(index+1)+' / '+tape.frames.length],['Change',f.kind+(f.side?' · '+f.side:'')],['Elapsed',seconds(f.t)+' s']];
    if (Number.isFinite(f.price) && f.price>0) fields.push(['Price',format(f.price)+' USD']);
    if (Number.isFinite(f.quantity)) fields.push(['Shares',String(f.quantity)]);
    if (f.orderRef) fields.push(['Recorded reference',String(f.orderRef)]);
    if (f.sessionNs != null) fields.push(['Session time',String(f.sessionNs)+' ns']);
    for (const [label,val] of fields) {
      const term = document.createElement('dt'), desc = document.createElement('dd');
      term.textContent = label; desc.textContent = val; info.append(term,desc);
    }
    const body = panel.querySelector('tbody'); body.replaceChildren();
    for (let i = 0; i < Math.max(f.bids.length,f.asks.length); ++i) {
      const b = f.bids[i], a = f.asks[i], row = body.insertRow();
      for (const val of [b?.[1],b&&format(b[0]),a&&format(a[0]),a?.[1]]) row.insertCell().textContent = val ?? '—';
    }
    get('fork').disabled = !(f.bids.length || f.asks.length);
    get('backwin').disabled = start===0; get('forwardwin').disabled = end===tape.frames.length;
    get('previous').disabled=index===0;
    get('step').disabled = next()<0;
  }

  function next() {
    const filter = get('filter').value;
    return tape.frames.findIndex((f,i)=>i>index && (!filter || filter===f.kind));
  }
  function tick() {
    if (!panel.isConnected || !panel.parentNode) return stop();
    const n = next();
    if (n < 0) return stop();
    timer = setTimeout(()=>{ show(n); tick(); }, Math.max(16,(tape.frames[n].t-tape.frames[index].t)/+get('speed').value));
  }
  function load(data) {
    validate(data); controls.forEach(el=>el.disabled=false); stop(); tape = data; index = 0; start = selectedPrice = undefined;
    get('seek').max = tape.frames.length-1;
    get('marks').replaceChildren(new Option('Bookmarks',''));
    get('filter').replaceChildren(new Option('All events',''));
    for (const type of new Set(tape.frames.map(f=>f.kind))) get('filter').add(new Option(type,type));
    panel.querySelector('.replay-source').textContent = (tape.synthetic ? 'Synthetic session' : 'Local historical session')+' · '+tape.instrument+' · '+tape.frames.length+' events';
    get('method').textContent = tape.source+'. Each horizontal strip shows the supplied displayed quantity in shares at a USD price. Darker fill means more shares within this chart window. Elapsed time runs left to right. A step holds the last recorded snapshot until the next event; simultaneous events share a time coordinate. Each remains individually inspectable. '+(tape.synthetic?'All generated levels are included.':'Prices beyond the supplied depth are unknown.');
    show(0,true);
  }

  get('previous').onclick=()=>{stop();show(index-1);};
  get('seek').oninput = ()=>{stop();show(+get('seek').value);};
  get('step').onclick = ()=>{ stop(); const n=next(); if(n>=0)show(n); };
  get('play').onclick = ()=>{ if(timer !== undefined) return stop(); if(next()<0)show(0);get('play').textContent='Pause';tick(); };
  for (const c of ['speed','filter']) get(c).onchange = ()=>{get('step').disabled=next()<0;if(timer !== undefined){clearTimeout(timer);tick();}};
  get('zoom').onchange = ()=>show(index,true);
  get('backwin').onclick = ()=>{stop();show(Math.max(0,start - +get('zoom').value),true);};
  get('forwardwin').onclick = ()=>{stop();show(Math.min(tape.frames.length-1,end),true);};
  get('goto').onclick = ()=>{
    stop(); const target = get('seconds').valueAsNumber;
    if(!Number.isFinite(target))return;
    const n=tape.frames.findIndex(f=>f.t>=target*1000);show(n<0?tape.frames.length-1:n);
  };
  get('save').onclick = ()=>{
    const marks=get('marks');
    if(![...marks.options].some(o=>o.value===String(index)))marks.add(new Option('Event '+(index+1)+' · '+seconds(tape.frames[index].t)+' s',String(index)));
    marks.value=String(index);
  };
  get('marks').onchange = ()=>{stop();if(get('marks').value!=='')show(+get('marks').value);};
  get('fork').onclick = ()=>{
    stop();const f=tape.frames[index];
    window.dispatchEvent(new CustomEvent('fork-depth',{detail:structuredClone({bids:f.bids,asks:f.asks,
      priceScale:tape.priceScale,instrument:tape.instrument,source:tape.source,index,synthetic:tape.synthetic})}));
  };
  chart.onpointerdown = e=>{
    if (!tape) return;
    const point = new DOMPoint(e.clientX,e.clientY).matrixTransform(chart.getScreenCTM().inverse());
    const target=xdom[0]+(xdom[1]-xdom[0])*(point.x-78)/(940-78);
    const p=ydom[0]+(ydom[1]-ydom[0])*(282-point.y)/(282-22);
    selectedPrice=prices.reduce((best,curr)=>best===undefined||Math.abs(curr-p)<Math.abs(best-p)?curr:best,undefined);
    let chosen=start;
    for(let i=start;i<end && tape.frames[i].t<=target;i++)chosen=i;
    stop();show(chosen);chart.focus();
  };
  chart.onkeydown = e=>{
    if(!tape || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();stop();
    if(e.key==='ArrowLeft' || e.key==='ArrowRight')show(index+(e.key==='ArrowLeft'?-1:1));
    else {
      const current=prices.indexOf(selectedPrice??tape.frames[index].bids[0]?.[0]);
      selectedPrice=prices[Math.min(prices.length-1,Math.max(0,current+(e.key==='ArrowUp'?1:-1)))];show(index);
    }
  };
  get('file').onchange = async ()=>{
    try {
      const file=get('file').files[0]; if(!file)return;
      if(file.size>8_388_608)throw new Error('Maximum local replay size is 8 MiB.');
      load(JSON.parse(await file.text()));err.textContent='';
    } catch(e){err.textContent=e.message;}
  };
  try {
    const response = await fetch(fixtureURL);
    if (!response.ok) throw new Error('Could not load replay fixture.');
    const data = await response.json();
    if(panel.isConnected)load(data);
  } catch(e){panel.querySelector('.replay-source').textContent='Replay unavailable';err.textContent=e.message;}
}
