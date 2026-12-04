const $ = id => document.getElementById(id);
let csrf = "";
async function api(path, method = "GET", data) {
  const res = await fetch("/v1/" + path, {method, headers:{"Content-Type":"application/json","X-CSRFToken":csrf},body:data === undefined ? undefined : JSON.stringify(data)});
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Request failed.");
  if (result.csrf) csrf=result.csrf;
  return result;
}
function handle(action) {return async event => {event.preventDefault();try {await action(event);}catch(e){$("message").textContent=e.message;}};}
function button(label,action) {const node=document.createElement("button");node.textContent=label;node.onclick=handle(action);return node;}
async function load(){
  const session = await api("session");
  $("auth").hidden=!!session.username;$("private").hidden=!session.username;
  $("message").textContent=session.username ? "Signed in as "+session.username : "Guest";
  if (!session.username) return;
  const records=await api("items");
  $("items").replaceChildren(...records.items.map(item=>{
    const li=document.createElement("li");const details=document.createElement("details");const summary=document.createElement("summary");summary.textContent=item.title+" · "+item.kind;
    const pre=document.createElement("pre");pre.textContent=JSON.stringify(item.content,null,2);
    details.append(summary,pre,button("Delete record",async()=>{await api("items/"+item.id,"DELETE");await load();}));li.append(details);return li;
  }));
  const desk=await api("desk");
  $("balances").textContent="Simulated cash $"+(desk.cash_cents/100).toFixed(2)+" · Buying power $"+(desk.account.buying_power/100).toFixed(2)+" · "+desk.position+" shares";
  $("fills").textContent=JSON.stringify(desk.events,null,2);
  $("toggle").textContent=desk.halted ? "Resume new orders" : "Halt new orders";
  $("toggle").onclick=handle(async()=>{await api("desk/"+(desk.halted?"resume":"halt"),"POST",{});await load();});
  $("orders").replaceChildren(...Object.values(desk.orders).map(order=>{
    const li=document.createElement("li");li.textContent=order.side+" "+order.quantity+" "+order.symbol+" · "+order.status+" · "+order.remaining+" open";
    if (["accepted","partial"].includes(order.status)) for(const action of ["step","cancel"]) li.append(button(action,async()=>{await api("desk/"+action,"POST",{client_id:order.client_id});await load();}));
    return li;
  }));
}
for(const kind of ["note","watchlist","research","experiment","portfolio","backtest","comparison","derivative","preference","bookmark"]) $("save").kind.add(new Option(kind,kind));
$("credentials").onsubmit=handle(async e=>{await api(e.submitter.value,"POST",Object.fromEntries(new FormData(e.target)));e.target.reset();await load();});
$("logout").onclick=handle(async()=>{await api("logout","POST",{});$("review").replaceChildren();await load();});
$("save").onsubmit=handle(async e=>{const record=Object.fromEntries(new FormData(e.target));try{record.content=JSON.parse(record.content);}catch{} await api("items","POST",record);e.target.reset();await load();});
$("preview").onsubmit=handle(async e=>{const f=Object.fromEntries(new FormData(e.target));const r=await api("desk/preview","POST",{symbol:"SIM",side:f.side,quantity:Number(f.quantity),limit_cents:Number(f.limit_cents)});
  $("review").replaceChildren("Review "+r.ticket.side+" "+r.ticket.quantity+" SIM @ $"+(r.ticket.limit_cents/100).toFixed(2)+" · expires "+new Date(r.expires).toLocaleTimeString()+" ",button("Confirm simulated order",async()=>{await api("desk/reviews/"+r.id,"POST",{confirm:r.id});$("review").replaceChildren();await load();}));});
$("deletion").onsubmit=handle(async e=>{if (!confirm("Delete this account, research records and simulated orders?"))return;await api("account","DELETE",Object.fromEntries(new FormData(e.target)));e.target.reset();await load();});
$("analyst-query").onsubmit=handle(async event=>{
  const data=Object.fromEntries(new FormData(event.target));
  const result=await api("analyst","POST",{tool:"inspect_recovery_event",mode:data.mode,step:Number(data.step),question:data.question});
  $("citation").textContent=result.evidence.id+" · "+result.evidence.detail;
});
load().catch(e=>$("message").textContent=e.message);
