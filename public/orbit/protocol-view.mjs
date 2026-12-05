const dataset = new URL('../data/orbit-protocol.json', import.meta.url);
const sheets = new URL('./protocol.css', import.meta.url);
const stages = ['Encoded','Ingress','Decoded','Validated','Matched + IPC','Accounting + feed','Durable commit','Serialized','Received'];
const labels = ['Client encode','TCP ingress','Gateway decode','Order validation','Native match + IPC','Accounting + feed','SQLite commit','Response encode','TCP receipt'];
const names = {FIX:{A:'Logon',D:'New limit order',G:'Replace request',F:'Cancel request','8':'Execution report','3':'Session reject','1':'Test request','0':'Heartbeat','5':'Logout'},OUCH:{O:'Enter order',A:'Order accepted',X:'Cancel request',C:'Order canceled',J:'Order rejected',E:'Order executed'},ITCH:{A:'Add displayed order',E:'Resting execution',X:'Reduce size',D:'Delete displayed order'}};
const versions = {FIX:'FIX 4.4',OUCH:'OUCH 5.0',ITCH:'TotalView-ITCH 5.0'};
const sourceLinks = {
  FIX:'https://fixtrading.org/packages/fix-tagvalue-encoding/',
  OUCH:'https://www.nasdaqtrader.com/content/technicalsupport/specifications/TradingProducts/OUCH5.0.pdf',
  ITCH:'https://www.nasdaqtrader.com/content/technicalsupport/specifications/dataproducts/NQTVITCHSpecification.pdf'
};
function el(tag, text, cls) {
  const n=document.createElement(tag);
  if (text!==null && text!==undefined) n.textContent=String(text);
  if (cls) n.className=cls;
  return n;
}
function link(text,url) {const a=el('a',text);a.href=url;return a}
function group(...content) {const n=el('div',null,'pl-row');n.append(...content);return n}
function box(title,...content) {const n=el('section',null,'pl-card');n.append(el('h2',title),...content);return n}
function choose(label, values, selected, change) {
  const l=el('label',label),s=el('select');
  for (const [value,name] of values) {const o=el('option',name);o.value=value;s.append(o)}
  s.value=selected;s.addEventListener('change',()=>change(s.value));l.append(s);return l;
}
function statistics(entries) {
  const list=el('dl',null,'pl-stats');
  for(const [label,value] of entries){const item=el('div');item.append(el('dt',label),el('dd',value));list.append(item)}
  return list;
}
function table(columns,rows) {
  const wrap=el('div',null,'pl-scroll'),t=el('table'),head=el('thead'),body=el('tbody'),row=el('tr');
  for(const col of columns) {const h=el('th',col);h.scope='col';row.append(h)}
  head.append(row);t.append(head,body);
  for(const values of rows){const tr=el('tr');for(const v of values){const td=el('td');if(v instanceof Node)td.append(v);else td.textContent=String(v);tr.append(td)}body.append(tr)}
  wrap.append(t);return wrap;
}
function duration(ns) {
  if(ns>=1e6) return (ns/1e6).toFixed(2)+' ms';
  return (ns/1000).toFixed(ns>=10000?1:2)+' µs';
}
function nav(route) {
  const n=el('nav',null,'pl-nav');n.setAttribute('aria-label','Systems laboratory');
  for(const [id,name] of [['protocol','Protocol Lab'],['packets','Packet Inspector'],['latency','Latency Observatory']]) {
    const a=link(name,'#'+id);if(route===id)a.setAttribute('aria-current','page');n.append(a);
  }
  return n;
}
function describe(p) {return names[p.protocol]?.[p.kind]||p.kind}
function packetLink(p) {return link(p.protocol+' '+p.kind+' · '+describe(p),'#packets?event='+encodeURIComponent(p.id))}
function overview(main,data) {
  const body=el('div');main.append(body);
  let rail='FIX';
  function draw(){
    const trace=data.traces[rail], packets=data.packets.filter(p=>p.scope===rail);
    const order=packets.find(p=>p.direction==='client → venue' && p.command);
    const fill=packets.find(p=>p.protocol==='ITCH' && p.kind==='E');
    const flow=el('ol',null,'pl-flow');
    for(const [name,desc] of [['Client','Persistent TCP session'],['Gateway',versions[rail]+' decoding'],['Native venue','C++ price–time matcher'],['Consumer','Synthetic ITCH reconstruction']]){
      const n=el('li');n.append(el('strong',name),el('small',desc));flow.append(n)
    }
    const action=group(packetLink(order),packetLink(fill));
    const comparison=statistics([['Committed commands',trace.nativeDepthChecks],['TCP connections',trace.tcpConnections],['ITCH messages',trace.feedFrames],['Open at final check',trace.independentITCH.openOrders]]);
    const g=trace.udp;
    const events=table(['Delivery','Sequence','Consumer result','Last applied'],g.events.map(e=>[e.mode,e.sequence,e.outcome,e.high]));
    body.replaceChildren(group(choose('Order-entry session',Object.keys(data.traces).map(x=>[x,versions[x]]),rail,v=>{rail=v;draw()})),
      box('From ticket to displayed depth',flow,comparison,action),box('Recovering the UDP feed',
        el('p','The sender omitted packet 2, repeated packet 1, then sent 4 before 3. The consumer held its sequence and applied the missing suffix from the local retransmission archive.'),
        statistics([['Gap observations',g.gaps],['Duplicate deliveries',g.duplicates],['Recovered through',g.high],['Final native depth',g.depthMatched?'Matched':'Different']]),events),
      box('Protocol profile',el('p',rail==='FIX'?'FIX 4.4 carries session control, day limit orders, cancel and replace requests, execution reports and selected rejects. The loopback profile uses one synthetic participant and bounded exact-request retries.':'OUCH 5.0 carries visible day limit entries and full cancels with zero appendage length. The recorded channel uses SoupBinTCP data-packet framing and reports acceptance, cancellation, execution and selected entry rejects.'),
        el('p','The publication stream covers displayed additions, maker executions, reductions and deletions. A second decoder compiled from the historical replay implementation checked the output.'),
        group(link(versions[rail]+' specification',sourceLinks[rail]),link('ITCH specification',sourceLinks.ITCH))));
  }
  draw();
}
function network(main,data) {
  const p=data.partition,body=el('div');main.append(body);
  let index=1;
  function draw() {
    const frame=p.frames[index];
    const picker=choose('Failure sequence',p.frames.map((r,i)=>[String(i),(i+1)+' · '+r.event]),String(index),v=>{index=Number(v);draw()});
    const cash=value=>'$'+(value/10000).toFixed(2);
    body.replaceChildren(box('One disconnected instrument',
      el('p','Recorded on one host. Two loopback TCP connections reached separate native matching shards through the existing account-bound gateway. Both instruments reserved cash against one SQLite authority.'),
      group(picker),statistics([['ALPHA committed',frame.heads.ALPHA],['BETA committed',frame.heads.BETA],['Cash balance',cash(frame.cash)],['Unreserved cash',cash(frame.available)]]),
      el('p',frame.event+'.'),group(link('Compare local acknowledgment timings','#latency'),link('Inspect a separate captured order','#packets'))));
  }
  draw();
}
function inspector(main,data) {
  const params=new URLSearchParams(location.hash.split('?')[1]||'');
  let selected=data.packets.find(p=>p.id===params.get('event')) || data.packets.find(p=>p.protocol==='OUCH' && p.kind==='O');
  let filter='All', field=0;
  const controls=el('div'), body=el('div');main.append(controls,body);
  function show(){
    const list=data.packets.filter(p=>filter==='All'||p.protocol===filter);
    controls.replaceChildren(group(choose('Protocol',['All','FIX','OUCH','ITCH'].map(k=>[k,k]),filter,v=>{
      filter=v;selected=data.packets.find(p=>v==='All'||p.protocol===v);field=0;show()
    }),choose('Captured message',list.map(p=>[p.id,p.id+' · '+p.protocol+' '+describe(p)]),selected.id,v=>{
      selected=data.packets.find(p=>p.id===v);field=0;show()
    })));
    const p=selected, hex=el('div',null,'pl-hex');
    hex.setAttribute('aria-label','Raw message bytes in hexadecimal');
    const bytes=p.hex.match(/../g).map((byte,i)=>{const s=el('span',byte);s.title='Offset '+i;return s});
    hex.append(...bytes);
    const summary=el('output',null,'pl-selected');summary.setAttribute('aria-live','polite');
    function highlight(i) {
      field=i;
      const [key,offset,n,val]=p.fields[i];
      bytes.forEach((b,j)=>b.classList.toggle('marked',j>=offset&&j<offset+n));
      summary.textContent=key+' · '+val+' · '+n+' byte'+(n===1?'':'s')+' at offset '+offset;
    }
    const selector=choose('Highlight field',p.fields.map(([name,offset,length],i)=>[String(i),name+' · '+offset+' + '+length]),String(field),v=>highlight(Number(v)));
    const fieldCells=p.fields.map(([name,offset,width,value],i)=>{
      const b=el('button',name);b.type='button';b.className='pl-field';
      b.addEventListener('click',()=>{selector.querySelector('select').value=String(i);highlight(i)});
      return [b,offset,width,value];
    });
    const ordered=p.order==null?[]:data.packets.filter(q=>q.scope===p.scope&&String(q.order)===String(p.order));
    const chain=p.command==null?[]:data.packets.filter(q=>q.scope===p.scope&&q.command===p.command);
    const related=(rows)=>rows.length?table(['Message','Direction'],rows.map(q=>[packetLink(q),q.direction])):el('p','This session-control frame has no linked order.');
    body.replaceChildren(box(describe(p),statistics([['Wire profile',versions[p.protocol]],['Direction',p.direction],['Session',p.connection],['Captured at','+'+duration(p.elapsedNs)],['Sequence',p.sequence??'Unsequenced'],['Length',bytes.length+' B'],['Order',p.order??'—'],['Execution',p.execution??'—']]),
      group(selector),summary,hex,table(['Decoded field','Byte offset','Bytes','Value'],fieldCells)),
      box('Command chain',el('p','Native command '+(p.command??'—')+' · '+p.scope+' capture. Feed publication and response records share the same command identifier.'),related(chain)),
      box('Order DNA in this recording',related(ordered)),el('p','Payload validation passed. FIX offsets include the tag, delimiter and value. Binary offsets include the recorded OUCH transport header where present. ITCH records show application payloads before UDP wrapping.'));
    highlight(field);
  }
  show();
}
function observatory(main,data) {
  let idx=0, trace='medianTrace';
  const body=el('div');main.append(body);
  function draw() {
    const g=data.latency[idx],selected=g[trace],time=g.metrics.total;
    const plot=el('ol',null,'pl-waterfall');
    let acc=0;
    for(const [i,key] of stages.entries()){
      const row=el('li'),line=el('div',null,'pl-track'),mark=el('i');mark.style.marginLeft=(acc/selected.total*100)+'%';mark.style.width=(selected[key]/selected.total*100)+'%';acc+=selected[key];line.append(mark);row.append(el('span',labels[i]),line,el('code',duration(selected[key])));plot.append(row);
    }
    const slowest=stages.reduce((a,b)=>selected[a]>selected[b]?a:b);
    const download=link('Download all '+data.raw.rows+' raw timings (CSV)',new URL('../data/'+data.raw.file,import.meta.url));download.download=data.raw.file;
    body.replaceChildren(group(choose('Workload',data.latency.map((a,i)=>[String(i),a.rail+' · '+a.workload]),String(idx),v=>{idx=Number(v);draw()}),
      choose('Selected order',[['medianTrace','Median-ranked observation'],['tail','Slowest observation']],trace,v=>{trace=v;draw()})),
      box('Client to acknowledgment',statistics([['Median',duration(time.p50)],['95th percentile',duration(time.p95)],['99th percentile',duration(time.p99)],['Orders',g.count]]),
        el('p','Five loopback runs per protocol. Each accepted command crossed a SQLite FULL commit before the venue sent the response.')),
      box('Order '+selected.order+' · run '+selected.run,plot,el('p',labels[stages.indexOf(slowest)]+' took '+duration(selected[slowest])+' of this order’s '+duration(selected.total)+' round trip. Native matching includes process IPC. The final interval ends when the client has read every response.')),
      box('Stage distribution',table(['Measured interval','p50','p95','p99','Maximum'],stages.map((s,i)=>[labels[i],...['p50','p95','p99','max'].map(p=>duration(g.metrics[s][p]))])),download),
      box('Measurement boundary',el('p',data.host.hardware+' · '+data.host.os+' · '+data.host.compiler+'. '+data.host.clock+'. Each workload used eight warm-up orders per run. These traces measure local wall time and include Python, TCP, SQLite and native-process IPC.'),el('p','Account posting and feed validation share an interval. Queue waiting, hardware wire time and individual CPU instructions were uninstrumented. The gateway has a quantity and tick check and a single-instrument route.')));
  }
  draw();
}
export async function renderProtocol(root,route) {
  if(!document.querySelector('link[data-protocol-sheet]')){
    const css=document.createElement('link');css.rel='stylesheet';css.href=sheets;css.dataset.protocolSheet='';document.head.append(css);
  }
  const main=el('section',null,'pl-shell');root.replaceChildren(main);
  main.append(nav(route),el('h1',({protocol:'Protocol Lab',packets:'Packet Inspector',latency:'Latency Observatory',network:'Market Network'})[route]||'Protocol Lab'),
    el('p',({protocol:'Follow a recorded synthetic order across a local exchange.',packets:'Read the bytes that entered and left the research venue.',latency:'Trace the elapsed time from client encoding to the final response.',network:'Follow instrument reservations during a recorded local connection failure.'})[route]));
  const status=el('p','Loading recorded session…');main.append(status);
  try{
    const r=await fetch(dataset);
    if(!r.ok)throw new Error('capture unavailable');
    const data=await r.json();
    status.remove();
    (route==='packets'?inspector:route==='latency'?observatory:route==='network'?network:overview)(main,data);
    if(route==='protocol') network(main,data);
  }catch(err){status.textContent='The recorded session could not be opened. Reload to retry.';if(!main.contains(status))main.append(status);console.warn('Protocol capture',err.message)}
}
