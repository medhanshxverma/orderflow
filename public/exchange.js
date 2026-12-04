import * as S from './session.js';
import {drawing,glyph} from './floor-art.js';
import {$,main,head,modal,notice,esc,repo} from './ui.js';
let timer=null,tick=0,aggregate=false,selected=null;
export function stop(){clearInterval(timer);timer=null;}
const cash=v=>v==null?'—':S.px(v);
const visible=(items,html)=>items.map(html).join('');
export function inspect(id){
    const entries=S.history.filter(e=>e.id===id||e.other===id);
    if(!entries.length)return;
    const c=S.tape.find(c=>(c[1]===0||c[1]===1)&&String(c[2])===id),o=S.state.book.find(o=>o.id===id);
    if(!c)return;
    const rows=entries.map((e,i)=>'<option value="'+i+'">#'+e.seq+' · '+e.kind+'</option>').join('');
    modal('Order DNA','<p class="meta">OFX · synthetic order '+esc(id)+'</p><div class="stats"><div><small>Instruction</small><b>'+(c[3]?'Sell':'Buy')+' '+(c[1]?'market':'limit')+'</b></div><div><small>Original quantity</small><b>'+c[5]+'</b></div><div><small>Limit</small><b>'+(c[1]?'Market':cash(c[4]))+'</b></div></div><label>Lifecycle event<select id="dnastep">'+rows+'</select></label><p class="notice" id="dnadetail"></p><div id="dnastatus"></div><h3>Execution record</h3><div class="scroll"><ol>'+entries.filter(e=>e.kind==='trade').map(e=>'<li>#'+e.seq+' · '+e.qty+' at '+cash(e.price)+' with order '+(e.id===id?e.other:e.id)+'</li>').join('')+'</ol></div>');
    function display(){
        const pos=Number($('dnastep').value),e=entries[pos];let rem=0;
        for(const a of entries.slice(0,pos+1)){if(a.kind==='trade'&&a.other===id)rem-=a.qty;else rem=a.remaining;}
        const reason={accepted:'The exchange admitted the instruction.',trade:'The incoming order met a resting order at its price.',rested:'The remainder joined the end of its price queue.',refresh:'A new displayed slice joined the tail.',reduced:'The quantity reduction retained priority.',replaced:'The amendment lost time priority.',expired:'The unmatched remainder expired.',cancelled:'The order was removed at its owner’s request.'};
        $('dnadetail').textContent='#'+e.seq+' · '+reason[e.kind]+' Remaining after this event: '+rem+'.';
        const level=o?S.depth()[o.side].find(l=>l.price===o.price):null;
        $('dnastatus').textContent='Arrival event #'+entries[0].seq+' · Current status: '+(o?'resting, position '+(level.orders.findIndex(a=>a.id===id)+1)+' at '+cash(o.price):entries.at(-1).kind==='trade'?'filled':entries.at(-1).kind)+'.';
    }
    $('dnastep').selectedIndex=entries.length-1;$('dnastep').onchange=display;display();
}
function plate(compact){return '<figure class="plate"><div class="platehead"><strong>The Matching Floor</strong><span class="legend"><span><i></i> Bid</span><span class="sell"><i></i> Ask</span></span></div><div id="diagram"></div><figcaption class="platefoot"><span class="meta" id="caption">Loading C++ engine</span>'+(compact?'<button id="quick">Buy 12 shares</button>':'<button id="toggledepth">Aggregate depth</button>')+'</figcaption></figure>';}
function repaint(){
    if(!$('diagram'))return;
    $('diagram').replaceChildren(drawing(S.state.book,inspect,aggregate && !$('quick'),S.state.events));
    const stat=S.stats();$('caption').textContent='Spread '+cash(stat.spread)+' · '+S.state.book.length+' resting';
    if($('levels')){
        const d=S.depth().flat(),total=d.length;
        $('levels').innerHTML=visible(d.slice(0,100),l=>'<tr><td>'+(l.orders[0].side?'Ask':'Bid')+'</td><td>'+cash(l.price)+'</td><td>'+l.qty+'</td><td>'+l.orders.slice(0,12).map(o=>'<button type="button" data-inspect="'+o.id+'">'+o.id+'</button>').join(' · ')+(l.orders.length>12?' +'+(l.orders.length-12):'')+'</td></tr>')||'<tr><td colspan="4">Empty book</td></tr>';
        $('levels').onclick=e=>{if(e.target.dataset.inspect)inspect(e.target.dataset.inspect)};
        $('tablelimit').textContent='Showing '+Math.min(total,100)+' price levels. Queue blocks show the nearest three levels on each side and the first six orders per level.';
        $('events').innerHTML=S.history.slice(-12).reverse().map(e=>'<li><span class="mono">#'+e.seq+'</span><span>'+e.kind+(e.kind==='trade'?' · '+e.qty+' @ '+cash(e.price):'')+'</span><button class="linkbtn" data-id="'+e.id+'">'+(e.id==='0'?'Venue':e.id)+'</button></li>').join('');
        $('events').onclick=e=>{if(e.target.dataset.id)inspect(e.target.dataset.id)};
        const orders=S.state.book.slice(0,2048),last=$('resting').value;
        $('resting').innerHTML=orders.map(o=>'<option value="'+o.id+'">'+o.id+' · '+(o.side?'ask':'bid')+' '+o.remaining+' @ '+cash(o.price)+'</option>').join('');
        if(orders.some(o=>o.id===last))$('resting').value=last;
        $('branchstats').innerHTML=branchStats();
        $('returnbook').hidden=!S.branch;
    }
}
function branchStats(){
    if(!S.branch)return 'Original synthetic session';
    const now=S.stats(),before=S.stats(S.branch.book),trades=S.history.filter(e=>e.seq>S.branch.seq&&e.kind==='trade');
    const volume=trades.reduce((s,e)=>s+e.qty,0);
    return 'Hypothetical branch · displayed bid depth '+before.buy+' → '+now.buy+', ask depth '+before.sell+' → '+now.sell+'. Spread '+cash(before.spread)+' → '+cash(now.spread)+'. '+volume+' executed'+(volume?' at VWAP '+cash(trades.reduce((s,e)=>s+e.qty*e.price,0)/volume):'')+'.';
}
async function act(fn,msg){
    try{await fn();repaint();notice(typeof msg==='function'?msg():msg??S.state.result);}
    catch(e){notice(e.message);}
}
export async function ready(){if(!S.tape.length)await S.restore(S.seeded());repaint();}
export function overview(){
    main.innerHTML='<section class="hero"><div><span class="eyebrow">Electronic markets laboratory</span><h1>Behind<br> every <em>trade.</em></h1><p>Explore the algorithms, decisions, and data that make electronic markets work.</p><div class="actions"><a class="button primary" href="#exchange">Enter the exchange</a><button id="tour">Guided exhibition</button></div><div class="textlinks"><a href="#journal">Explore the research</a><a href="'+repo+'">View source</a></div></div>'+plate(true)+'</section><p class="sr" id="notice" role="status"></p><section><div class="section-title"><h2>Inside the laboratory</h2><span class="meta">Experiments &amp; field notes</span></div><div class="entries">'+[['exchange','Place an order.','Follow a single instruction through the engine.'],['replay','Rewind a market.','Trace liquidity as the order book changes.'],['lab','Run an experiment.','Test the rules that govern an execution.']].map(([r,t,d])=>'<a class="entry" href="#'+r+'">'+glyph(r)+'<h3>'+t+'</h3><p>'+d+'</p></a>').join('')+'</div></section><div class="indexlinks"><a href="#derivatives">Derivatives Studio</a><a href="#quant">Forecasting</a><a href="#risk">Risk Office</a><a href="#network">Market Network</a><a href="#engine">Engine Room</a></div>';
    $('quick').onclick=()=>act(()=>S.submit(1,0,0,12),()=>{const fills=S.state.events.filter(e=>e.kind==='trade');$('caption').textContent=fills.length?'Bought '+fills.reduce((s,e)=>s+e.qty,0)+' · last '+cash(fills.at(-1).price):'Empty ask queue';return $('caption').textContent;});
}
export function exchange(){
    main.innerHTML=head('Electronic exchange','The Matching Floor','Place a simulated instruction, select a queue block, and follow its execution.')+'<div class="grid2"><div class="stack">'+plate(false)+'<div class="toolbar"><button id="play">Play stream</button><button id="step">Step</button><label>Speed<select id="speed"><option value="1800">1×</option><option value="900">2×</option><option value="450">4×</option></select></label><button id="reset">Reset</button></div><section class="panel"><h3>Fork the Market</h3><p id="branchstats"></p><div class="toolbar"><button id="fork">Fork this state</button><button id="returnbook">Restore original</button><a href="#workspace">Save experiment</a></div></section><section><h3>Order book</h3><small id="tablelimit"></small><div class="scroll"><table class="booktable"><thead><tr><th>Side</th><th>Price</th><th>Displayed</th><th>Orders, FIFO</th></tr></thead><tbody id="levels"></tbody></table></div></section></div><aside class="stack"><section class="panel"><span class="eyebrow">OFX · simulation</span><h3>Order ticket</h3><form id="ticket" class="stack"><div class="formgrid"><label>Side<select name="side"><option value="0">Buy</option><option value="1">Sell</option></select></label><label>Order type<select name="op"><option value="0">Limit</option><option value="1">Market</option></select></label><label>Limit price<input name="price" type="number" min=".01" max="10000" step=".01" value="100.01" required></label><label>Shares<input name="qty" type="number" min="1" max="1000000" value="12" required></label><label>Time in force<select name="tif"><option value="0">GTC</option><option value="1">IOC</option><option value="2">FOK</option><option value="3">Post only</option></select></label><label>Iceberg peak<input type="number" name="peak" min="0" max="1000000" value="0" required></label></div><button class="primary">Submit order</button></form><p id="notice" class="notice" role="status">Ready for a simulated instruction.</p><details><summary>Manage resting orders</summary><label>Order<select id="resting"></select></label><small>Replace uses the ticket’s price and quantity.</small><div class="toolbar"><button id="amend">Replace</button><button id="cancel">Cancel</button><button id="inspect">Inspect</button></div></details></section><section class="panel"><h3>Event tape</h3><ol class="tape" id="events"></ol></section></aside></div>';
    const f=$('ticket');f.elements.op.onchange=()=>{f.elements.price.disabled=f.elements.op.value==='1';};
    f.onsubmit=e=>{e.preventDefault();const v=f.elements,op=+v.op.value;act(()=>S.submit(op,+v.side.value,op?0:Math.round(+v.price.value*10000),+v.qty.value,+v.tif.value,+v.peak.value),()=>S.state.result==='ok'?'Order '+(1000+S.tape.length)+' · '+S.state.events.at(-1)?.kind:S.state.result);};
    function increment(){const n=tick++;return S.submit(n%3===0?1:0,n%2,n%3===0?0:1000000+(n%2?1:-1)*(1+n%3)*100,5+n%12);}
    $('step').onclick=()=>act(increment,'One synthetic command processed.');
    $('play').onclick=()=>{if(timer){stop();$('play').textContent='Play stream';}else{timer=setInterval(()=>act(increment,'Synthetic stream running.'),+$('speed').value);$('play').textContent='Pause stream';}};
    $('speed').onchange=()=>{if(timer){stop();$('play').onclick();}};
    $('toggledepth').onclick=()=>{aggregate=!aggregate;$('toggledepth').textContent=aggregate?'Individual orders':'Aggregate depth';repaint();};
    $('fork').onclick=()=>{stop();$('play').textContent='Play stream';if(S.branch){notice('Restore the original before starting another branch.');return;}S.fork();repaint();notice('Branch created. Submit a hypothetical order.');};
    $('returnbook').onclick=()=>act(S.original,'Original state restored.');
    $('reset').onclick=()=>{stop();tick=0;$('play').textContent='Play stream';S.forgetBranch();act(()=>S.restore(S.seeded()),'Experiment reset.');};
    $('inspect').onclick=()=>inspect($('resting').value);
    $('amend').onclick=()=>{if(!f.elements.qty.reportValidity()||!f.elements.price.reportValidity())return;const o=S.state.book.find(o=>o.id===$('resting').value);if(o)act(()=>S.submit(3,o.side,Math.round(+f.elements.price.value*10000),+f.elements.qty.value,0,0,o.id));};
    $('cancel').onclick=()=>{const id=$('resting').value;if(id)act(()=>S.submit(2,0,0,0,0,0,id));};
}

