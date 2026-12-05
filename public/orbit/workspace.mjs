import {groups,library,homepage} from './home.mjs';
import {orbitScene,safe,money,rows} from './scene.mjs';
import {select,inspector,causal,pulse,capital,atlas,sculpture,eventButtons,stats} from './analysis.mjs';
import {context as c,active,open,recording,execute,play,stop,playing,subscribe} from './session.mjs';
import {scenarios} from './kernel-rules.mjs';
import {exportView,file} from './exports.mjs';
import {notebook,saveEvidence} from './notebook.mjs';
const saved='orderflow.orbit.layout',prefs=()=>{try{return JSON.parse(localStorage.getItem(saved))||{};}catch{return {};}};
let following=false,knownStep=0,unsub,teardown,gen=0,checkpoint,fullEvents=[],eventKey='',eventView=null,depth={},options={},windowIndex,latestRoute;
const externalResearch=['parallel','matrix','arena','workbench','observatory'],protocol=['protocol','latency','packets'];
const info={theatre:'Inspect a participant, venue, or recorded message. The simulation starts paused.',causal:'Follow the dependencies that produced a recorded event.',pulse:'Read event activity and published book observations on the same clock.',sculpture:'Inspect how displayed liquidity changes through price and time.',capital:'Inspect cash, inventory and transfers in the simulated economy.',time:'Capture the scheduler, pending messages, random streams and all three venue books.',atlas:'Compare the three venues available to the simulated router.','orbit-floor':'Submit a human instruction and follow it through the same gateway as the agents.',scenarios:'Start a reproducible session with a specified intervention.',reports:'Read the evidence and reproduce the experiment.'};
export function leave(){gen++;stop();unsub?.();unsub=null;if(typeof teardown==='function')teardown();teardown=null;document.body.classList.remove('exhibit');}
export async function home(root){
 if(!root.querySelector('.orbit-hero'))root.innerHTML=homepage(active()??(await recording()).view);
 const navigate=e=>{const p=e.target.closest('[data-part],[data-venue],[data-ev]');if(!p)return;if(p.dataset.ev){location.hash='causal?event='+encodeURIComponent(p.dataset.ev);return;}
  Object.assign(c,{participant:p.dataset.part??'',venue:p.dataset.venue??c.venue,event:'',order:''});location.hash='theatre';};
 root.querySelector('.hero-network').onclick=navigate;
 root.querySelector('.hero-network').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();navigate(e);}};
}
const api={open,view:()=>active(),checkpoint:()=>execute('snapshot'),restore:s=>execute('restore',{snapshot:s}),saveEvidence};
async function all(v){
 const key=v.sessionId+'|'+v.branchId+'|'+v.steps+'|'+v.eventCount;
 if(v!==eventView){const d=await execute('ledger');fullEvents=d.events;eventView=v;eventKey=key;}return fullEvents;
}
function theatre(v){
 const category=v.participants.find(p=>p.id===c.participant)?.role??'';
 return '<div class="orbit-stage">'+orbitScene(v,{...c,category,detail:c.zoom,animated:playing()&&!matchMedia('(prefers-reduced-motion: reduce)').matches})+'</div><div class="orbit-tools">'+select('Focus','zoom',[['1','Ecosystem'],['2','Venue'],['3','Role'],['4','Participant'],['5','Order or execution']],c.zoom)+select('Participant','actor',[['','All participants'],...v.participants.map(p=>[p.id,p.id])],c.participant)+select('Venue','hub',v.venues.map(x=>x.id),c.venue)+'<button aria-pressed="'+following+'" data-action="follow">'+(following?'Stop following':'Follow participant')+'</button><button data-action="turn">Rotate orbit</button><button data-action="panleft">Pan left</button><button data-action="panright">Pan right</button><button data-action="center">Recenter</button></div>'+(c.zoom>=4?eventButtons(v.events.filter(e=>!c.participant||e.participantId===c.participant),c.zoom===5?16:5):'')+'<p>Large labeled circles are venues. Outer nodes are participants, with size increasing by recent event count. Hollow nodes are routing or publication services. Lines connect recorded endpoints and dots mark sampled messages. Orbit distance is schematic.</p><details><summary>Accessible participant table</summary>'+rows(['Participant','Role','Inventory','Delivered time ms'],v.participants.map(p=>[p.id,p.role,p.inventory,p.observed.time]))+'</details>';
}
function floor(v){
 const venue=v.venues.find(x=>x.id===c.venue)??v.venues[0],human=v.participants.find(p=>p.id==='human');
 return '<div class="orbit-tools">'+select('Venue','hub',v.venues.map(x=>x.id),venue.id)+'<a href="#exchange">Standalone FIFO and iceberg laboratory</a></div><div class="orbit-stage" id="orbit-book"></div>'+stats([['Best bid USD',money(venue.bid)],['Best ask USD',money(venue.ask)],['Available cash USD',money(human.availableCash)],['Available shares',human.availableInventory]])+'<form class="orbit-forms" id="human-ticket">'+select('Side','side',['buy','sell'],'buy')+select('Instruction','type',['limit','market','cancel','replace'],'limit')+'<label>Limit USD<input name="price" type="number" min=".01" max="10000" step=".01" value="100.00"></label><label>Shares<input name="quantity" type="number" min="1" max="300" value="4" required></label><label>Working human order<select name="working"><option value="">Choose for cancel / replace</option>'+human.workingOrders.filter(o=>o.venueId===venue.id).map(o=>'<option>'+safe(o.id)+'</option>').join('')+'</select></label><button>Review instruction</button></form><div id="confirm-ticket"></div><h2>Displayed queue</h2>'+rows(['ID','Participant','Side','Limit USD','Displayed','FIFO sequence'],venue.book.map(o=>[o.id,o.participantId,o.side?'Ask':'Bid',money(o.price),o.shown,o.priority]))+'<h2>Order DNA</h2>'+select('Select order','order',[['','Choose an order'],...v.orders.filter(o=>o.venueId===venue.id).map(o=>[o.id,o.id+' · '+o.participantId])],c.order)+(c.order?eventButtons(fullEvents.filter(e=>[e.orderId,e.buyOrderId,e.sellOrderId].includes(c.order)),32):'');
}
function time(v){
 return stats([['Current branch',v.branchId],['Seed',v.seed],['Scheduler steps',v.steps],['Pending tasks',v.metrics.queued]])+'<div class="orbit-tools"><button data-action="capture">Capture checkpoint</button><button data-action="restore" '+(checkpoint?'':'disabled')+'>Restore checkpoint</button><button data-action="download-cp" '+(checkpoint?'':'disabled')+'>Download checkpoint</button><label>Import checkpoint<input type="file" id="import-cp" accept=".json"></label></div><p>'+safe(checkpoint?'Checkpoint '+checkpoint.digest+' · step '+checkpoint.state.steps:'No checkpoint captured during this visit.')+'</p><form class="orbit-forms" id="branch-form"><label>New branch ID<input name="branch" required maxlength="32" value="branch-'+(v.steps+1)+'"></label><button>Branch current state</button></form><h2>Session phases</h2>'+rows(['Phase','Time ms','Event'],v.phaseHistory.map(p=>[p.phase,p.time,p.eventId]))+'<a href="#parallel">Compare controlled branches</a>';
}
function scenarioPage(v){return '<form class="orbit-forms" id="scene-form">'+select('Scenario','scenario',Object.keys(scenarios),v.config.scenario)+'<label>Seed<input name="seed" type="number" min="0" max="4294967295" value="'+v.seed+'" required></label><button>Launch scenario</button></form>'+rows(['Scenario','Research question'],Object.entries(scenarios).map(([k,x])=>[k,x.question]));}
function persist(p){try{localStorage.setItem(saved,JSON.stringify({...prefs(),...p}));}catch{}}
export function resetLayout(){localStorage.removeItem(saved);Object.assign(c,{zoom:1,pan:0});}
export async function workspace(root,route){
 const token=++gen;latestRoute=route;const present=()=>token===gen&&root.isConnected;
 const p=prefs();const ext=externalResearch.includes(route)||protocol.includes(route)||route==='reports';
 const view=active()??(await recording()).view;if(!present())return;
 const query=new URLSearchParams(location.hash.split('?')[1]);if(route==='theatre'&&query.has('agent')){Object.assign(c,{participant:query.get('agent'),event:'',order:''});}
 if(route==='causal'&&query.has('event'))Object.assign(c,{event:query.get('event'),order:''});
 root.innerHTML='<div class="orbit-shell"><div class="orbit-top"><a href="#overview">← Overview</a><div class="orbit-tools">'+select('Layout','preset',['Explorer','Trader','Researcher'],p.preset??'Explorer')+'<button data-action="layout">Reset layout</button><button data-action="inspector">Inspector</button><button data-action="exhibit">Exhibition</button></div></div><div class="workspace-panes '+(p.hide?'hide-inspector':'')+'"><nav class="rail" aria-label="Orbit workspaces"><details '+(matchMedia('(min-width:891px)').matches?'open':'')+'><summary>Workspaces</summary>'+groups.map(([name,links])=>'<h3>'+name+'</h3><div>'+links.map(r=>'<a href="#'+r+'" '+(r===route?'aria-current="page"':'')+'>'+library[r]+'</a>').join('')+'</div>').join('')+'</details></nav><section class="orbit-center"><div class="shell-meta">Orbit / '+(externalResearch.includes(route)?'Research':protocol.includes(route)?'Local engineering evidence':'Synthetic market')+'</div><h1>'+safe(library[route])+'</h1><p>'+safe(info[route]??'')+'</p><div id="orbit-content"></div></section><aside class="context-pane" aria-label="Context inspector"><span class="shell-meta">Context inspector</span><div id="orbit-inspector"></div><label>Panel width<input type="range" min="18" max="32" value="'+Number(p.width??22)+'" id="panel-size"></label></aside></div><div class="orb-timeline"><button data-action="back">Back one step</button><button data-action="play">Play</button><button data-action="step">Step</button>'+select('Playback','speed',[[700,'1×'],[300,'2×'],[120,'5×']],p.speed??700)+'<label>Recorded step<input type="range" id="seek-step" min="0" max="200" value="200"></label><output id="orbit-clock"></output><a href="#time">Time Machine</a></div><div class="orbit-tools">'+select('Evidence export','format',['json','csv','md','svg','png'],'json')+'<button data-action="export">Download</button><a href="#notebook">Research Notebook</a></div><p role="status" id="orbit-feedback"></p></div>';
 const $=sel=>root.querySelector(sel),slot=$('#orbit-content'),tell=text=>{if(present())$('#orbit-feedback').textContent=text;};
 $('.orbit-top').after($('.orb-timeline'));
 const panes=$('.workspace-panes');panes.style.setProperty('--inspect-width',Number(p.width??22)+'%');
 let v=view,revision=0;
 async function paint(next=v,force=false){
  v=next;const current=++revision;if(!present())return;
  knownStep=Math.max(knownStep,v.steps);$('#seek-step').max=knownStep;$('#seek-step').value=v.steps;$('[data-action=back]').disabled=v.steps===0;
  $('#orbit-clock').textContent=v.phase+' · '+v.time+' ms · step '+v.steps+' · '+v.branchId;
  $('[data-action=play]').textContent=playing()?'Pause':'Play';$('[data-action=step]').disabled=v.done;$('[data-action=play]').disabled=v.done;
  if(!ext&&['causal','pulse','capital','orbit-floor'].includes(route)){await all(v);if(!present()||current!==revision)return;}
  const detailed={...v,events:eventKey.startsWith(v.sessionId+'|'+v.branchId+'|')&&fullEvents.length>=v.events.length?fullEvents:v.events};
  $('#orbit-inspector').innerHTML=inspector(detailed,c)+(following&&c.participant?'<h3>Following '+safe(c.participant)+'</h3>'+eventButtons(detailed.events.filter(e=>[e.source,e.destination,e.participantId].includes(c.participant)),3):'');
  if(ext||route==='notebook')return;
  if(route==='theatre')slot.innerHTML=theatre(v);
  if(route==='atlas')slot.innerHTML=atlas(v);
  if(route==='causal'){slot.innerHTML=causal(v,c,fullEvents);const input=$('#event-query');if(input)input.oninput=()=>{const term=input.value.toLowerCase().slice(0,70);$('#event-results').innerHTML=term?eventButtons(fullEvents.filter(e=>[e.eventId,e.orderId,e.tradeId,e.participantId,e.eventType].some(x=>String(x??'').toLowerCase().includes(term))),20):'';};}
  if(route==='pulse')slot.innerHTML=pulse(v,fullEvents,windowIndex);
  if(route==='capital')slot.innerHTML=capital(v,fullEvents,options);
  if(route==='sculpture')slot.innerHTML=sculpture(v,depth);
  if(route==='time')slot.innerHTML=time(v);
  if(route==='scenarios')slot.innerHTML=scenarioPage(v);
  if(route==='orbit-floor'){
   slot.innerHTML=floor(v);const {drawing}=await import('../floor-art.js');if(!present()||current!==revision)return;
   $('#orbit-book').append(drawing(v.venues.find(n=>n.id===c.venue).book,id=>{Object.assign(c,{order:String(id),event:''});paint();}));
  }
 }
 async function action(key){
  if(key==='play'){if(playing()){stop();paint();}else play(Number($('[data-opt=speed]').value),e=>tell(e.message));}
  if(key==='back'){stop();await execute('seek',{step:v.steps-1});}
  if(key==='step'){const button=$('[data-action=step]');button.disabled=true;try{if(!active())tell('Opening the simulated venues…');await execute('step',{count:1});tell('');}finally{button.disabled=Boolean(active()?.done);}}
  if(key==='layout'){resetLayout();location.hash='theatre';if(route==='theatre'){leave();await workspace(root,route);}}
  if(key==='follow'){following=!following;if(following&&!c.participant)c.participant='maker-1';c.event='';c.order='';await paint();}
  if(key==='panleft'||key==='panright'){c.offsetX=Math.max(-90,Math.min(90,(c.offsetX??0)+(key==='panleft'?-30:30)));await paint();}
  if(key==='center'){following=false;Object.assign(c,{offsetX:0,offsetY:0,zoom:1,pan:0,participant:'',event:'',order:''});await paint();}
  if(key==='turn'){c.pan=(c.pan+20)%360;await paint();}
  if(key==='exhibit'){document.body.classList.toggle('exhibit');$('[data-action=exhibit]').textContent=document.body.classList.contains('exhibit')?'Exit exhibition':'Exhibition';}
  if(key==='inspector'&&matchMedia('(max-width:670px)').matches){const dlg=document.querySelector('#dialog');document.querySelector('#dialogtitle').textContent='Context inspector';const body=document.querySelector('#dialogbody');body.innerHTML=$('#orbit-inspector').innerHTML;body.onclick=e=>{const ev=e.target.closest('[data-ev]');if(ev){dlg.close();location.hash='causal?event='+encodeURIComponent(ev.dataset.ev);}else if(e.target.closest('a'))dlg.close();};dlg.showModal();return;}
  if(key==='inspector'){panes.classList.toggle('hide-inspector');persist({hide:panes.classList.contains('hide-inspector')});}
  if(key==='capture'){stop();checkpoint=await execute('snapshot');await paint();tell('Captured '+checkpoint.digest);}
  if(key==='restore'){stop();knownStep=0;await execute('restore',{snapshot:checkpoint});tell('Restored '+checkpoint.digest);}
  if(key==='download-cp')file('orbit-checkpoint.json',JSON.stringify(checkpoint));
  if(key==='export')await exportView($('[data-opt=format]').value,{...v,events:await all(v)},slot.querySelector('svg'));
 }
 root.onclick=async e=>{const el=e.target.closest('button,[data-ev],[data-part],[data-venue]');if(!el||!present())return;try{
  if(el.dataset.action)await action(el.dataset.action);
  else if(el.dataset.part!==undefined||el.dataset.venue||el.dataset.ev){
   if(el.dataset.ev){Object.assign(c,{event:el.dataset.ev,order:''});if(route!=='causal'){location.hash='causal?event='+encodeURIComponent(c.event);return;}}
   else Object.assign(c,{participant:el.dataset.part??'',venue:el.dataset.venue??c.venue,event:'',order:''});await paint();
  }else if(el.hasAttribute('data-window')){windowIndex=Number(el.dataset.window);await paint();}
  else if(el.hasAttribute('data-rotate')){depth.turn=depth.turn===-1?1:-1;await paint();}
  else if(el.hasAttribute('data-scale')){depth.scale=depth.scale===1.7?1:1.7;await paint();}
 }catch(err){tell(err.message);}};
 root.onkeydown=e=>{if(e.key==='Escape'&&document.body.classList.contains('exhibit'))action('exhibit');if(['Enter',' '].includes(e.key)&&e.target.matches('g.orb-target')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}};
 root.onchange=async e=>{const key=e.target.dataset.opt,val=e.target.value;try{
  if(key==='preset'){persist({preset:val});location.hash={Explorer:'theatre',Trader:'orbit-floor',Researcher:'parallel'}[val];}
  if(key==='actor'||key==='hub'||key==='order'||key==='zoom'){Object.assign(c,key==='actor'?{participant:val,event:'',order:''}:key==='hub'?{venue:val,participant:'',event:'',order:''}:key==='order'?{order:val,event:''}:{zoom:Number(val)});await paint();}
  if(['style','side','venue'].includes(key)&&route==='sculpture'){depth[key]=val;await paint();}
  if(['first','second'].includes(key)){options[key]=val;await paint();}
  if(key==='speed'){persist({speed:Number(val)});if(playing())play(Number(val),err=>tell(err.message));}
  if(e.target.id==='seek-step'){stop();await execute('seek',{step:Number(val)});}
  if(e.target.id==='depth-frame'){depth.frame=Number(val);await paint();}
  if(e.target.id==='panel-size'){persist({width:Number(val)});panes.style.setProperty('--inspect-width',Number(val)+'%');}
  if(e.target.id==='import-cp'){const f=e.target.files[0];if(!f)return;if(f.size>10000000)throw Error('Checkpoint exceeds 10 MB');const s=JSON.parse(await f.text());stop();await execute('restore',{snapshot:s});checkpoint=s;await paint();tell('Validated and restored checkpoint.');}
 }catch(err){tell(err.message);}};
 root.onsubmit=async e=>{if(!['human-ticket','branch-form','scene-form'].includes(e.target.id))return;e.preventDefault();try{stop();const f=e.target.elements;
  if(e.target.id==='human-ticket'){const args={venueId:c.venue,side:$('[data-opt=side]').value,orderType:$('[data-opt=type]').value,price:Math.round(+f.price.value*10000),quantity:+f.quantity.value,orderId:f.working.value};
   $('#confirm-ticket').innerHTML='<p>Review '+safe(args.orderType)+' · '+safe(args.side)+' '+args.quantity+' shares at '+safe(c.venue)+'</p><button id="send-human">Confirm simulated instruction</button>';
   $('#send-human').onclick=async()=>{try{await execute('manual',args);await execute('step',{count:16});tell('Instruction delivered through the simulation scheduler.');}catch(err){tell(err.message);}};}
  if(e.target.id==='branch-form'){knownStep=0;await execute('branch',{name:f.branch.value});tell('Created isolated branch.');}
  if(e.target.id==='scene-form'){knownStep=0;await execute('init',{config:{scenario:$('[data-opt=scenario]').value,seed:+f.seed.value},steps:1});Object.assign(c,{event:'',order:'',participant:''});location.hash='theatre';}
 }catch(err){tell(err.message);}};
 unsub=subscribe(next=>{paint(next).catch(err=>tell(err.message));});await paint();
 if(!present())return;
 if(externalResearch.includes(route)){const m=await import('./research.mjs');if(present())teardown=await m.renderResearch(slot,route,api);}
 if(protocol.includes(route)){const m=await import('./protocol-view.mjs');if(present())await m.renderProtocol(slot,route);}
 if(ext){
   const showExternal=()=>{
    const heading=externalResearch.includes(route)?'Experiment evidence':protocol.includes(route)?'Local loopback recording':'Published research';
    const values=[...slot.querySelectorAll('select')].filter(n=>n.selectedOptions?.length).slice(0,5).map(n=>[n.labels?.[0]?.firstChild?.textContent||'Selection',n.selectedOptions[0].textContent]);
    const dest=externalResearch.includes(route)?'orbit/research/README.md':protocol.includes(route)?'protocols/README.md':'docs/ORBIT.md';
    $('#orbit-inspector').innerHTML='<h2>'+heading+'</h2><p>'+safe(library[route])+'</p>'+stats(values)+'<p>'+safe(route==='observatory'?'Historical aggregates and bounded synthetic comparisons are labeled by source.':protocol.includes(route)?'Measured wall time, wire bytes and connection sequence belong to this recorded loopback session.':'Results and configuration belong to the selected experiment.')+'</p><a href="https://github.com/medhanshxverma/orderflow/blob/main/'+dest+'">Methods and source</a>';
   };
   showExternal();slot.addEventListener('change',()=>queueMicrotask(()=>{if(present())showExternal();}));slot.addEventListener('click',()=>queueMicrotask(()=>{if(present())showExternal();}));
  }
 if(route==='notebook')notebook(slot,api);
 if(route==='reports'){const m=await import('./reports.mjs');if(present())await m.reports(slot);}
}
