import {library} from './orbit/home.mjs';
let orbitModule;const orbit=async()=>orbitModule??=await import('./orbit/workspace.mjs');
import {$,main,dialog,head,modal,notice,esc,repo,download} from './ui.js';
import * as S from './session.js';
let floorModule;
const floor = async () => floorModule ??= await import('./exchange.js');
const inspect = async id => (await floor()).inspect(id);
const routes={...library,overview:'Overview',exchange:'Exchange',replay:'Market Replay',lab:'Market Laboratory',quant:'Quant Studio',strategy:'Strategy Lab',derivatives:'Derivatives Studio',trading:'Trading Desk',risk:'Risk Office',engine:'Engine Room',network:'Market Network',journal:'Research Journal',workspace:'Workspace',settings:'Settings',about:'About'};
const aliases={exchange:'FIFO priority limit market order iceberg cancel book Order DNA Fork the Market',replay:'historical Nasdaq ITCH LOBSTER liquidity landscape',lab:'First Come First Served Better Price partial fill all or nothing FOK spread anatomy',quant:'forecast features logistic regression model FI-2010 volatility chronological',strategy:'backtesting autopsy portfolio accounting',derivatives:'Black Scholes Merton implied volatility binomial Greeks Monte Carlo payoff surface',engine:'benchmark intrusive allocation throughput latency',journal:'Cost of a Match Anatomy of Liquidity Can the Book Predict the Market When Alpha Disappears The Mathematics of Uncertainty One Market Many Machines From C++ to the Browser',network:'shard infrastructure recovery replication',workspace:'save restore export snapshot',settings:'theme after hours trading floor motion'};
const tour=['exchange','exchange','exchange','quant','derivatives','engine'],instructions=['Submit a market buy from the ticket.','Select a queue block to inspect its Order DNA.','Fork this state and submit a second instruction.','Compare forecasts against a baseline.','Change a pricing input and inspect the Greeks.','Compare five native benchmark trials.'];
let guide=-1,serial=0,current='overview',exhibitionPending=false;
window.addEventListener('orbit-exhibition',()=>{if(current==='theatre'&&document.querySelector('[data-action=exhibit]')){if(!document.body.classList.contains('exhibit'))document.querySelector('[data-action=exhibit]').click();}else exhibitionPending=true;});
document.querySelector('.skip').onclick=e=>{e.preventDefault();main.focus();};
let chosenTheme='dark';
function theme(value){chosenTheme=['dark','light','system'].includes(value)?value:'dark';const resolved=chosenTheme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):chosenTheme;document.documentElement.dataset.theme=resolved;try{localStorage.setItem('orderflow-orbit-theme',chosenTheme)}catch{}$('theme').title=resolved==='dark'?'Switch to Daylight':'Switch to Midnight';document.querySelector('.mast .brand img').src=resolved==='dark'?'assets/mark.svg':'assets/mark-light.svg';}
try{theme(localStorage.getItem('orderflow-orbit-theme')??'dark')}catch{theme('dark')}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(chosenTheme==='system')theme('system')});
$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='dark'?'light':'dark');
$('dismiss').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};
function palette(menu=false){
    modal(menu?'Destination index':'Search OrderFlow',(menu?'':'<label>Search destinations, concepts and session orders<input id="query" autocomplete="off" placeholder="Try FIFO, Greeks, or an order ID"></label>')+'<div class="results" id="matches"></div>');
    let generation=0,extra=[];
    async function update(){const token=++generation;
        const q=($('query')?.value??'').toLowerCase();
        const nav=Object.entries(routes).filter(([r,t])=>(t+' '+(aliases[r]??'')).toLowerCase().includes(q)).map(([r,t])=>'<button data-route="'+r+'">'+t+'</button>');
        const ids=q?Array.from(new Set(S.history.map(e=>e.id))).filter(id=>id!=='0' && ('order '+id).includes(q)).slice(-12).reverse().map(id=>'<button data-id="'+id+'">Order '+id+' · inspect lifecycle</button>'):[];
        if(!menu&&q){const m=await import('./orbit/commands.mjs');const found=await m.commands(q,theme);if(token!==generation||!$('matches'))return;extra=found;}else extra=[];
        $('matches').innerHTML=nav.concat(ids,extra.map(([label],i)=>'<button data-extra="'+i+'">'+esc(label)+'</button>')).join('')||'<p>No matching destinations or orders.</p>';
    }
    update();if(!menu){$('query').oninput=update;$('query').focus();$('query').onkeydown=e=>{if(e.key==='Enter')$('matches').querySelector('button')?.click();}}
    $('matches').onclick=e=>{if(e.target.dataset.extra!==undefined){dialog.close();Promise.resolve(extra[Number(e.target.dataset.extra)]?.[1]()).catch(err=>modal('Command unavailable','<p>'+esc(err.message)+'</p>'));}else if(e.target.dataset.route){dialog.close();location.hash=e.target.dataset.route;}else if(e.target.dataset.id)inspect(e.target.dataset.id);};
}
$('menu').onclick=()=>palette(true);$('search').onclick=()=>palette(false);
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();palette();}});
async function analyst(){
    const legacy=['exchange','floor-preview','workspace'].includes(current);
    if(legacy&&!S.initialized)await S.restore(S.seeded());
    const {explain,topics}=await import('./analyst.js');
    const recommended={engine:'benchmark',quant:'forecast',strategy:'cost',derivatives:'price',risk:'risk',network:'recovery'}[current];
    const topicOrder=Object.keys(topics).sort((a,b)=>Number(b===recommended)-Number(a===recommended));
    modal('The Analyst','<p class="meta">Deterministic research tools</p><p>Choose a question about the current synthetic exchange or its evidence.</p><div class="toolbar"><button data-q="spread">Explain the spread</button><button data-q="fill">Trace the last fill</button><button data-q="study">Inspect the evidence</button></div><label>Research annotation<select id="researchtopic">'+topicOrder.map(t=>'<option value="'+t+'">'+topics[t]+'</option>').join('')+'</select></label><button id="explain">Read annotation</button><div id="answer" role="status"></div>');
    const {analystControls}=await import('./orbit/analyst-view.mjs');await analystControls($('dialogbody'));
    $('explain').onclick=async()=>{
        const answer=$('answer'),args={workload:$('workload')?.value,model:main.querySelector('[name=model]')?.value};
        if(current==='derivatives'){
            const f=main.querySelector('form');
            if(f?.elements.spot){const v=f.elements;args.contract={s:+v.spot.value,k:+v.strike.value,t:+v.days.value/365,r:+v.rate.value/100,q:+v.yield.value/100,v:+v.vol.value/100,kind:v.kind.value};}
        }
        try{const result=await explain($('researchtopic').value,args);answer.replaceChildren();
            const p=document.createElement('p'),a=document.createElement('a');p.textContent=result.text;a.href=result.url;a.textContent=result.source;answer.append(p,a);
        }catch(e){answer.textContent=e.message;}
    };
    $('dialogbody').onclick=async e=>{const q=e.target.dataset.q;if(!q||!$('answer'))return;
        if(!legacy&&(q==='spread'||q==='fill')){
            const answer=$('answer');answer.textContent='Reading the current session…';
            try{const {open,execute,context}=await import('./orbit/session.mjs'),v=await open(),vn=v.venues.find(n=>n.id===context.venue)??v.venues[0],source=v.sessionId+' / '+v.branchId+' / step '+v.steps;
                if(q==='spread'){answer.textContent=vn.ask==null||vn.bid==null?vn.id+' has a one-sided or empty book. A spread is unavailable. Evidence · '+source:vn.id+' best ask '+S.px(vn.ask)+' less best bid '+S.px(vn.bid)+' gives '+S.px(vn.ask-vn.bid)+'. Evidence · '+source;}
                else{const ledger=await execute('ledger'),trade=ledger.events.filter(x=>x.eventType==='trade').at(-1);answer.textContent=trade?trade.venueId+' filled '+trade.quantity+' shares at '+S.px(trade.price)+' between '+trade.buyerId+' and '+trade.sellerId+'. Evidence · '+source+' / '+trade.eventId:'No trades recorded at '+source+'.';}
            }catch(err){answer.textContent=err.message;}return;
        }
        const s=S.stats(),trade=S.history.filter(a=>a.kind==='trade').at(-1);
        if(q==='spread')$('answer').textContent=s.spread===null?'Both sides need a quote to calculate the spread.':'Best ask '+S.px(s.ask)+' less best bid '+S.px(s.bid)+' gives '+S.px(s.spread)+'. Source: current WASM book at event #'+S.history.at(-1).seq+'.';
        if(q==='fill')$('answer').textContent=trade?'Event #'+trade.seq+': incoming order '+trade.id+' traded '+trade.qty+' shares with resting order '+trade.other+' at '+S.px(trade.price)+'.':'This session has no executions yet.';
        if(q==='study')$('answer').innerHTML='<p>Each benchmark configuration has five seeded native trials. The study records event creation and timing overhead.</p><a href="data/benchmark.json">Inspect raw evidence</a>';
    };
}
$('analyst').onclick=analyst;
function guidebar(){
    const el=$('guide');if(guide<0){el.replaceChildren();return;}
    el.innerHTML='<div class="guidebar"><b>Exhibition '+(guide+1)+'/6</b><span>'+instructions[guide]+'</span><button id="advance">'+(guide===5?'Finish':'Next')+'</button><button id="leave">Exit</button></div>';
    $('leave').onclick=()=>{guide=-1;guidebar();};$('advance').onclick=()=>{guide++;if(guide>=tour.length)guide=-1;else location.hash=tour[guide];guidebar();};
}
function startTour(){guide=0;guidebar();location.hash=tour[0];}
function workspace(){
    main.innerHTML=head('Guest workspace','Your experiments.','Save a command snapshot in this browser or transfer it as a versioned JSON file.')+'<section class="panel stack"><h3>Exchange snapshot</h3><p id="stored"></p><div class="toolbar"><button id="save" class="primary">Save current state</button><button id="load">Restore saved state</button><button id="export">Export JSON</button></div><label>Import snapshot<input id="import" type="file" accept=".json,application/json"></label><p role="status" id="notice"></p></section><section class="report"><div><h3>Private research workspace</h3><p>Authenticated storage and broker configuration run in a separate local environment.</p></div><a href="'+repo+'/tree/main/institution">Private setup</a></section>';
    function summary(){try{const data=JSON.parse(localStorage.getItem('orderflow-snapshot')||'null');$('stored').textContent=data?data.commands.length+' saved commands for '+data.instrument+'.':'No snapshot saved on this device.';$('load').disabled=!data;}catch{notice('Browser storage is unavailable. Use JSON export.');}}
    $('save').onclick=()=>{try{localStorage.setItem('orderflow-snapshot',JSON.stringify(S.snapshot()));summary();notice('Saved.');}catch{notice('Storage unavailable. Export the snapshot instead.');}};
    async function load(d){await S.restoreSnapshot(d);location.hash='exchange';}
    $('load').onclick=async()=>{try{await load(JSON.parse(localStorage.getItem('orderflow-snapshot')));}catch(e){notice(e.message);}};
    $('export').onclick=()=>download('orderflow-snapshot.json',S.snapshot());
    $('import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>1024*1024)throw Error('Snapshot exceeds 1 MiB');await load(JSON.parse(await f.text()));}catch(e){notice(e.message);}};
    summary();
}
async function render(){
    const version=++serial;floorModule?.stop();orbitModule?.leave();main.onclick=main.onkeydown=main.onchange=main.onsubmit=null;if(dialog.open)dialog.close();$('dialogbody').onclick=null;
    const r=location.hash.slice(1).split('?')[0]||'overview';current=r;document.title=(routes[r]??'Page unavailable')+' · OrderFlow';
    guidebar();main.removeAttribute('class');
    if(r==='overview'){
        if(main.querySelector('.hero-network')){
            const visit=async e=>{const n=e.target.closest('[data-ev],[data-part],[data-venue]');if(!n)return;const {context}=await import('./orbit/session.mjs');Object.assign(context,{participant:n.dataset.part??'',venue:n.dataset.venue??'OFX',order:'',event:n.dataset.ev??''});location.hash=n.dataset.ev?'causal?event='+encodeURIComponent(n.dataset.ev):'theatre';};
            main.querySelector('.hero-network').onclick=visit;main.querySelector('.hero-network').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();visit(e);}};
        }else{const m=await orbit();if(version===serial)await m.home(main);}
    }
    else if(r==='floor-preview'){
        if($('diagram')?.dataset.opening && !S.initialized){
            const diagram=$('diagram'), quick=$('quick'), picker=$('floorinspect');
            let busy=false;
            const activate=async (action,id)=>{
                if(busy)return;busy=true;quick.disabled=true;
                $('caption').textContent='Opening the exchange…';
                try{
                    const m=await floor();
                    if(version!==serial)return;
                    await m.ready();
                    if(version!==serial)return;
                    delete diagram.dataset.opening;diagram.onclick=null;diagram.onkeydown=null;
                    m.overview();
                    if(action==='buy') quick.click();else m.inspect(id);
                }catch(error){
                    if(version===serial){quick.disabled=false;$('caption').textContent='Could not open the engine. Select an order or buy to retry.';}
                }finally{busy=false;}
            };
            quick.onclick=()=>activate('buy');
            picker.onclick=()=>activate('inspect',$('floororder').value);
            const openBlock=e=>{const block=e.target.closest('[data-order]');if(block){e.preventDefault();activate('inspect',block.dataset.order);}};
            diagram.onclick=openBlock;diagram.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')openBlock(e);};
        }else{const m=await floor();if(version!==serial)return;m.overview();await m.ready();}
        $('tour').onclick=startTour;
    }
    else if(r==='exchange'){const m=await floor();if(version!==serial)return;m.exchange();}
    else if(Object.hasOwn(library,r)){const m=await orbit();if(version===serial){await m.workspace(main,r);if(exhibitionPending&&r==='theatre'){exhibitionPending=false;main.querySelector('[data-action=exhibit]')?.click();}}}
    else if(r==='workspace')workspace();
    else if(r==='settings'){
        main.innerHTML=head('Preferences','Settings.','Appearance preferences apply to this browser.')+'<section class="panel stack"><label>Theme<select id="pref"><option value="light">Daylight</option><option value="dark">Midnight</option><option value="system">System preference</option></select></label><p>Animations respect the system’s reduced-motion setting. The market stream starts paused.</p><p>Press Ctrl+K or Cmd+K to search. Use Tab to move between controls, Enter to activate them, and Escape to close a panel.</p></section>';
        $('pref').value=chosenTheme;$('pref').onchange=()=>theme($('pref').value);
    }else if(r==='about'){
        main.innerHTML=head('Project notes','About OrderFlow.','An independent laboratory for the mechanics of electronic markets, directed by Medhansh Verma.')+'<section class="panel stack"><h3>From instruction to evidence</h3><p>A single C++20 matcher drives the native CLI and worker-hosted WebAssembly exchange. The public laboratory pairs simulated interactions with recorded, reproducible engineering studies.</p><p>Medhansh studies Computer Science and Economics at the University of Virginia. The specification and project direction are his. Codex assisted with implementation, experiments, and documentation.</p><div class="indexlinks"><a href="'+repo+'">Source repository</a><a href="'+repo+'/blob/main/docs/CASE_STUDY.md">Engineering case study</a><a href="'+repo+'/blob/main/ACCEPTANCE.md">Acceptance matrix</a></div></section>';
    }else if(r==='main'){history.replaceState(null,'','#overview');return render();}
    else {
        main.innerHTML='<div class="pagehead" role="status">Opening '+esc(routes[r]??'destination')+'…</div>';
        if(['engine','lab','journal'].includes(r)){const m=await import('./research-view.js');if(version!==serial)return;await m[r]();}
        else if(r==='replay'){const m=await import('./history-view.js');if(version!==serial)return;await m.renderHistory(main);}
        else if(['quant','derivatives','strategy','risk'].includes(r)){const m=await import('./quant/index.js');if(version!==serial)return;await m.renderQuant(main,r);}
        else if(['network','trading'].includes(r)){const m=await import('./institution-view.js');if(version!==serial)return;await m.renderInstitution(main,r);}
        else main.innerHTML=head('Index','Page unavailable.','Select a destination from the index.')+'<a href="#overview">Back to overview</a>';
    }
    if(['strategy','quant','derivatives','risk','trading','network','journal','engine','replay'].includes(r)){
        const links={strategy:['workbench','arena'],quant:['observatory','workbench'],derivatives:['notebook','reports'],risk:['capital','scenarios'],trading:['orbit-floor','capital'],network:['protocol','packets'],journal:['reports','notebook'],engine:['latency','protocol'],replay:['observatory','sculpture']}[r];
        const nav=document.createElement('nav');nav.className='orb-subnav';nav.setAttribute('aria-label','Related Orbit workspaces');nav.innerHTML=links.map(k=>'<a href="#'+k+'">'+library[k]+' ↗</a>').join('');main.querySelector('h1')?.parentElement?.after(nav);
    }
    if(r==='network'){
        const section=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');section.className='orbit-finance';summary.textContent='Trace cross-instrument reservations during a local partition';section.append(summary,body);main.append(section);
        section.ontoggle=async()=>{if(section.open&&!body.childElementCount){const m=await import('./orbit/protocol-view.mjs');if(section.isConnected)await m.renderProtocol(body,'network');}};
    }
    if(['risk','trading','strategy','quant'].includes(r)){const m=await import('./orbit/finance.mjs');if(version===serial)m.financePanel(main,r);}
    if(r==='exchange'||r==='workspace')await (await floor()).ready();
}
window.addEventListener('fork-depth',async({detail})=>{
    try{
        const commands=[];for(const [side,levels] of [detail.bids,detail.asks].entries())for(const [p,q] of levels){
            const price=p*10000/detail.priceScale;if(!Number.isSafeInteger(price)||price<100||price%100||price>100000000||!Number.isSafeInteger(q)||q>1000000||q<1)throw Error('This snapshot exceeds the synthetic venue’s price or quantity limits.');
            const n=commands.length+1;commands.push([n,0,1000+n,side,price,q,0,0]);
        }
        if(commands.some(c=>c[3]===0)&&commands.some(c=>c[3]===1)&&Math.max(...commands.filter(c=>!c[3]).map(c=>c[4]))>=Math.min(...commands.filter(c=>c[3]).map(c=>c[4])))throw Error('Locked or crossed historical depth cannot seed this continuous venue.');
        await S.restore(commands);S.fork((detail.synthetic?'Synthetic replay':'Locally imported historical replay')+' · '+String(detail.instrument).slice(0,32)+' · frame '+Number(detail.index)+'. One hypothetical order per displayed level; historical queue priority is unknown. The recorded tape remains intact.');location.hash='exchange';
    }catch(e){modal('Fork unavailable','<p>'+esc(e.message)+'</p>');}
});
function run(){render().catch(e=>{const n=$('notice');if(n){n.className='notice';n.textContent='Could not initialize: '+e.message;}else main.innerHTML=head('Module error','Unable to open this view.',esc(e.message));});}
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);run();main.focus({preventScroll:true});});run();

