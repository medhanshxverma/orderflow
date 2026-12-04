const reportSource=new URL("./data/institution.json",import.meta.url);
const css=new URL("./institution-view.css",import.meta.url);
const localGuide="https://github.com/medhanshxverma/orderflow/tree/main/institution";
const money=ticks=>ticks===null?"Unavailable":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(ticks/10000);
const safe = value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const summary=(label,value)=>'<div><span>'+safe(label)+'</span><strong>'+safe(value)+'</strong></div>';
const node=(id,x,y,w,label)=>`<g class="inst-node" data-node="${id}"><rect x="${x}" y="${y}" width="${w}" height="40" rx="2"/><text x="${x+w/2}" y="${y+25}" text-anchor="middle">${label}</text></g>`;
let dataPromise, worker, nextID=0;
const pending=new Map();
function desk(action,...args){
    if(!worker){
        worker=new Worker(new URL("./desk-worker.js",import.meta.url),{type:"module"});
        worker.onmessage=({data})=>{
            const p=pending.get(data.id); if(!p)return;pending.delete(data.id);
            if (data.error)p.reject(Error(data.error));else p.resolve(data.state);
        };
        worker.onerror=()=>{for(const p of pending.values())p.reject(Error("Desk worker unavailable."));pending.clear();worker.terminate();worker=null;};
    }
    return new Promise((resolve,reject)=>{pending.set(++nextID,{resolve,reject});worker.postMessage({id:nextID,action,args});});
}

async function collateralFrames(el){
    const response=await fetch(new URL("./data/collateral.json",import.meta.url));
    if(!response.ok)throw Error("Collateral recording unavailable.");
    const data=await response.json();
    const panel=document.createElement("section");
    panel.innerHTML=`<h2>Collateral under failure</h2><p>Follow the same $100 of cash and ten ALPHA shares across two account-bound gateways.</p>
    <label>Collateral event<select class="collateral-select"></select></label><p class="inst-event" aria-live="polite"></p>
    <div class="inst-tbl"><table><thead><tr><th>Simulated account</th><th>Cash</th><th>Buy reserves</th><th>Available cash</th><th>ALPHA shares</th><th>Available ALPHA</th></tr></thead><tbody></tbody></table></div>
    <p class="inst-note"></p>`;
    el.append(panel);
    const select=panel.querySelector("select");
    for(const event of data.events){
        const option=document.createElement("option");option.value=event.step;option.textContent="Event "+event.step+" of "+data.events.length;select.append(option);
    }
    function draw(){
        const event=data.events[Number(select.value)-1];
        panel.querySelector(".inst-event").textContent=event.detail;
        panel.querySelector("tbody").innerHTML=Object.entries(event.accounts).map(([name,row])=>{
            const balance=row.ALPHA;
            return '<tr><th scope="row">'+safe(name)+'</th>'+[money(balance.cash),money(balance.reserved_cash),money(balance.available_cash),balance.shares,balance.available_shares].map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>';
        }).join('');
    }
    select.onchange=draw;draw();
    panel.querySelector(".inst-note").textContent=data.id+" · "+data.checks.length+" recorded checks. Buy reserves span both instruments.";
}

async function network(el){
    el.innerHTML=`<header class="pagehead"><p class="inst-kicker">Engine Room</p><h1>Market Network</h1><p>Trace a command through a crash, a leadership change, and recovery.</p></header><p role="status">Loading the recorded experiment…</p>`;
    dataPromise ??=fetch(reportSource).then(r=>{if(!r.ok)throw Error("Recovery recording unavailable.");return r.json();}).catch(e=>{dataPromise=null;throw e;});
    const report=await dataPromise;
    el.querySelector('[role="status"]').remove();
    el.insertAdjacentHTML("beforeend",`<div class="inst-topline"><strong>Recorded local experiment</strong><span>${safe(report.id)} · ${safe(report.platform.system)} / ${safe(report.platform.machine)}</span></div>
    <div class="inst-layout"><section class="inst-paper"><p class="instr-label">Command path</p><svg class="inst-schematic" viewBox="0 0 490 205" role="img" aria-label="Gateway routes commands to ALPHA and BETA matching processes. Both commit to a durable log consumed by a standby.">
    <path class="inst-edge" d="M77 78 H135 M135 77 V33 H174 M135 77 V123 H174 M270 33 H293 V81 H322 M270 123 H293 V81 M373 101 V150"/>
    ${node("gateway",6,58,101,"Gateway")}${node("alpha",165,13,112,"ALPHA shard")}${node("beta",165,103,112,"BETA shard")}${node("log",322,61,112,"Journal")}${node("consumer",316,150,120,"Consumer")}</svg>
    <label>Recorded event <input class="inst-seek" type="range" min="1" max="${report.events.length}" value="1"></label><div class="inst-actions"><button data-action="prev">Previous</button><button data-action="next">Next event</button></div></section>
    <aside class="inst-event" aria-live="polite"><p class="instr-label" data-event="step"></p><h2 class="inst-event-title" data-event="kind"></h2><p data-event="detail"></p><p class="inst-note" data-event="source"></p></aside></div>
    <h2>Recovery measurements</h2><div class="inst-stats">${summary("Outcomes checked",report.metrics.acknowledged_outcomes_checked)}${summary("Outcomes lost",report.metrics.acknowledged_outcomes_lost)}${summary("Duplicate outcomes",report.metrics.duplicate_logical_outcomes)}${summary("Restart & reconcile",report.metrics.recovery_ms+" ms")}</div>
    <details><summary>Durability contract and experiment limits</summary><p>${safe(report.contract)}</p><ul>${report.limitations.map(x=>"<li>"+safe(x)+"</li>").join("")}</ul><a href="${reportSource.href}">Download the recording</a></details>`);
    let i=0;
    function show(){
        const event=report.events[i];
        const id=event.component.includes("ALPHA")?"alpha":event.component.includes("BETA")?"beta":event.component==="consumer"?"consumer":["router","gateway"].includes(event.component)?"gateway":"log";
        for(const g of el.querySelectorAll("[data-node]"))g.classList.toggle("active",g.dataset.node===id);
        const field=(key,text)=>el.querySelector('[data-event="'+key+'"]').textContent=text;
        field("step","Event "+event.step+" / "+report.events.length);field("kind",event.kind);field("detail",event.detail);
        field("source",event.component+" · "+event.instrument+" · sequence "+event.sequence+" · reported lag "+event.lag);
        el.querySelector(".inst-seek").value=String(i+1);
        el.querySelector('[data-action="prev"]').disabled=i===0;el.querySelector('[data-action="next"]').disabled=i===report.events.length-1;
    }
    el.querySelector(".inst-seek").oninput=e=>{i=Number(e.target.value)-1;show();};
    el.querySelector('[data-action="prev"]').onclick=()=>{if(i>0)i--;show();};
    el.querySelector('[data-action="next"]').onclick=()=>{if(i<report.events.length-1)i++;show();};
    show();
    await collateralFrames(el);
}

async function trading(el){
    el.innerHTML=`<header class="pagehead"><p class="inst-kicker">Trading Desk</p><h1>The order ticket</h1><p>Trade OFX against a synthetic book with $10,000 in simulated cash. Each fill updates your account.</p></header>
    <div class="inst-topline"><strong>Guest simulation · OFX</strong><span data-field="seq">Opening the isolated WASM matcher…</span></div>
    <div class="inst-stats" data-field="stats"></div><div class="inst-layout"><section class="inst-paper"><h2>Review an order</h2><form class="inst-form">
    <label>Side<select name="side"><option value="0">Buy</option><option value="1">Sell</option></select></label>
    <label>Instruction<select name="kind"><option value="limit">Limit</option><option value="market">Market</option></select></label>
    <label>Quantity<input name="qty" type="number" min="1" max="100" step="1" value="5" required></label><label>Limit price ($)<input name="price" type="number" min=".01" max="10000" step=".01" value="100.01" required></label>
    <button class="primary" type="submit">Preview ticket</button></form><div class="inst-review" data-field="review"></div><p role="status" class="inst-msg"></p></section>
    <section><p class="instr-label">Synthetic order flow</p><h2>Move the queue</h2><p data-field="quote"></p><p>Send an external 20-share market order to consume the best displayed liquidity. Resting orders fill in price-time priority.</p>
    <div class="inst-actions"><button data-flow="0">Buy 20 shares</button><button data-flow="1">Sell 20 shares</button></div><button data-action="halt"></button></section></div>
    <h2>Desk orders</h2><div class="inst-tbl" data-field="orders"></div><h2>Execution ledger</h2><div class="inst-tbl" data-field="fills"></div>
    <details><summary>Accounting and private environments</summary><p data-field="basis"></p><p>Cash and fill notionals use integer ten-thousandths of a dollar. Equity uses the midpoint when both sides quote. Profit and loss uses weighted-average entry cost. Short sales, fees and interest are excluded. Refreshing the page clears the simulation.</p><p><a href="${localGuide}">Local authenticated workspace and broker setup</a></p><button data-action="reset">Reset simulated account</button></details>`;
    const ref=key=>el.querySelector('[data-field="'+key+'"]');
    const message=el.querySelector('[role="status"]');
    const form=el.querySelector("form");
    form.elements.kind.onchange=()=>{form.elements.price.disabled=form.elements.kind.value==="market";};
    function table(headers,rows){
        return '<table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+"</th>").join("")+"</tr></thead><tbody>"+rows.map(row=>"<tr>"+row.map(cell=>"<td>"+cell+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
    }
    function draw(s){
        ref("seq").textContent="Local engine · command "+s.sequence;
        ref("stats").innerHTML=summary("Account equity",money(s.equity))+summary("Cash",money(s.cash))+summary("Buying power",money(s.buyingPower))+summary("OFX position",s.shares+" shares");
        ref("quote").textContent="Best bid "+money(s.bid)+"  /  Best ask "+money(s.ask);
        ref("basis").textContent="Realized P&L "+money(s.realized)+" · Unrealized P&L "+money(s.unrealized)+" · Unreserved shares "+s.availableShares+".";
        const r=s.review;
        ref("review").innerHTML=r?`<div class="inst-event"><strong>Confirm ${r.side===0 ? "buy" : "sell"} ${r.qty} OFX ${r.market?"at market":"at "+money(r.price)}</strong><p>${r.immediate} shares currently executable. Review expires at ${safe(new Date(r.expires).toLocaleTimeString())}.</p><div class="inst-actions"><button data-action="confirm" class="primary">Confirm simulated order</button><button data-action="discard">Discard</button></div></div>`:"";
        if(r) for(const b of ref("review").querySelectorAll("button"))b.onclick=()=>act(b.dataset.action);
        ref("orders").innerHTML=s.orders.length?table(["Order","Side","Quantity","Limit","Status","Action"],s.orders.slice(0,100).map(o=>[safe(o.id),o.side===0?"Buy":"Sell",o.qty,o.market?"Market":money(o.price),safe(o.status),
            ["Working","Partially filled"].includes(o.status)?'<button data-cancel="'+safe(o.id)+'">Cancel</button>':"—"])):"<p>No desk orders yet.</p>";
        for(const b of ref("orders").querySelectorAll("button"))b.onclick=()=>act("cancel",b.dataset.cancel);
        ref("fills").innerHTML=s.fills.length?table(["Event","Order","Side","Filled","Price","Counterparty"],s.fills.slice(0,100).map(f=>[f.event,safe(f.id),safe(f.side),f.qty,money(f.price),safe(f.other)])):"<p>Executed quantities and prices will appear here.</p>";
        el.querySelector('[data-action="halt"]').textContent=s.halted?"Resume new desk orders":"Pause new desk orders";
    }
    async function act(action,...args){
        try{draw(await desk(action,...args));message.textContent=({confirm:"Order submitted to the simulator.",cancel:"Cancellation acknowledged.",reset:"Simulated account reset."})[action]||"";}
        catch(e){message.textContent=e.message;}
    }
    form.onsubmit=e=>{e.preventDefault();const cents=Math.round(100*Number(form.elements.price.value));
        act("review",Number(form.elements.side.value),Number(form.elements.qty.value),cents*100,form.elements.kind.value==="market");};
    for(const b of el.querySelectorAll("[data-flow]"))b.onclick=()=>act("step",Number(b.dataset.flow));
    el.querySelector('[data-action="halt"]').onclick=()=>act("halt");el.querySelector('[data-action="reset"]').onclick=()=>act("reset");
    await act("state");
}

export async function renderInstitution(root,route){
    const wrap=document.createElement("section");wrap.className="institution";
    if(!document.querySelector('link[data-institution]')){const style=document.createElement("link");style.rel="stylesheet";style.href=css.href;style.dataset.institution="";document.head.append(style);}
    root.replaceChildren(wrap);
    try{if(route==="network")await network(wrap);else if(route==="trading")await trading(wrap);else throw Error("Unknown institutional route.");}
    catch(e){const error=document.createElement("p");error.setAttribute("role","alert");error.textContent=e.message;wrap.append(error);}
}
