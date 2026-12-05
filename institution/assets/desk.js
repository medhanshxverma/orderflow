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
let user="", jobsTimer, requestKey=null, parametersFingerprint="";
async function refreshJobs(){
  clearTimeout(jobsTimer);
  const expectedUser=user;
  const {jobs}=await api("jobs");
  if(!user || user!==expectedUser)return;
  $("jobs").replaceChildren(...jobs.map(job=>{
    const li=document.createElement("li");
    li.textContent=job.parameters.scenario+" · "+job.parameters.levels+" orders × "+job.parameters.lot+" shares · "+job.state;
    if(["completed","failed"].includes(job.state)){
      li.append(button("Inspect",async()=>{
        const result=await api("jobs/"+job.id);
        if(user===expectedUser)$("job-output").textContent=JSON.stringify(result.result ?? result.error,null,2);
      }),button("Delete job",async()=>{await api("jobs/"+job.id,"DELETE");$("job-output").textContent="";await refreshJobs();}));
    }
    return li;
  }));
  if(jobs.some(j=>["queued","running"].includes(j.state)))jobsTimer=setTimeout(()=>refreshJobs().catch(e=>$("job-status").textContent=e.message),1500);
}
$("jobs-form").onsubmit=handle(async event=>{
  const raw=Object.fromEntries(new FormData(event.target));
  const parameters={scenario:raw.scenario,levels:Number(raw.levels),lot:Number(raw.lot)};
  const fingerprint=JSON.stringify(parameters);
  if(!requestKey || fingerprint!==parametersFingerprint){requestKey=crypto.randomUUID();parametersFingerprint=fingerprint;}
  const submit=event.submitter;submit.disabled=true;
  try{
    const job=await api("jobs","POST",{...parameters,request_key:requestKey});
    requestKey=null;
    $("job-status").textContent="Experiment "+job.id+" · "+job.state;
    await refreshJobs();
  } finally {submit.disabled=false;}
});
async function load(){
  const session = await api("session");
  if(user!==session.username){
    user=session.username;clearTimeout(jobsTimer);requestKey=null;
    for(const id of ["items","orders","fills","review","citation","jobs","job-output","job-status","balances"])$(id).replaceChildren();
  }
  $("auth").hidden=!!session.username;$("private").hidden=!session.username;
  $("message").textContent=session.username ? "Signed in as "+session.username : "Guest";
  if (!session.username) return;
  await refreshJobs();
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
for(const kind of ["note","watchlist","research","experiment","portfolio","backtest","comparison","derivative","preference","bookmark"]) $("save").elements.namedItem("kind").add(new Option(kind,kind));
$("credentials").onsubmit=handle(async e=>{await api(e.submitter.value,"POST",Object.fromEntries(new FormData(e.target)));e.target.reset();await load();});
$("logout").onclick=handle(async()=>{await api("logout","POST",{});$("review").replaceChildren();await load();});
$("save").onsubmit=handle(async e=>{const record=Object.fromEntries(new FormData(e.target));try{record.content=JSON.parse(record.content);}catch{} await api("items","POST",record);e.target.reset();await load();});
$("import-notebook").onsubmit=handle(async event=>{
  const form=event.target, file=form.elements.bundle.files[0], owner=user;
  if(!owner || !file || file.size>3800000)throw Error("Choose an Orbit notebook JSON file up to 3.8 MB.");
  const record=JSON.parse(await file.text());
  if(user!==owner)throw Error("Account changed. Choose the file again.");
  const item=await api("items/import-notebook","POST",record);
  form.reset();await load();
  if(owner===user)$("message").textContent="Imported "+item.title+" into your private research records.";
});
$("preview").onsubmit=handle(async e=>{const f=Object.fromEntries(new FormData(e.target));const r=await api("desk/preview","POST",{symbol:"SIM",side:f.side,quantity:Number(f.quantity),limit_cents:Number(f.limit_cents)});
  $("review").replaceChildren("Review "+r.ticket.side+" "+r.ticket.quantity+" SIM @ $"+(r.ticket.limit_cents/100).toFixed(2)+" · expires "+new Date(r.expires).toLocaleTimeString()+" ",button("Confirm simulated order",async()=>{await api("desk/reviews/"+r.id,"POST",{confirm:r.id});$("review").replaceChildren();await load();}));});
$("deletion").onsubmit=handle(async e=>{if (!confirm("Delete this account, research records and simulated orders?"))return;await api("account","DELETE",Object.fromEntries(new FormData(e.target)));e.target.reset();await load();});
$("analyst-query").onsubmit=handle(async event=>{
  const data=Object.fromEntries(new FormData(event.target));
  const result=await api("analyst","POST",{tool:"inspect_recovery_event",mode:data.mode,step:Number(data.step),question:data.question});
  $("citation").textContent=result.evidence.id+" · "+result.evidence.detail;
});
load().catch(e=>$("message").textContent=e.message);
