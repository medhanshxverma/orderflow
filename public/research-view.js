import {main,$,head,esc,repo} from './ui.js';
import {matcher} from './engine-api.js';
import {px} from './session.js';
const scenarios=[
 ['First Come, First Served','Which of two equal-price sellers trades first?','Both 20-share orders rest at 100.00. Read maker IDs in the executions.'],
 ['Better Price Wins','Can a later seller jump an older queue?','Order 2 offers one cent less than order 1.'],
 ['The Partial Fill','What remains after an incoming order trades only part of a resting quote?','Inspect remaining displayed shares after execution.'],
 ['Walking the Book','How does sweeping more than one level change average cost?','Three offers step up by one cent apiece.'],
 ['Vanishing Liquidity','How does cancelling the best offer affect a buyer?','The first seller cancels before the buyer arrives.'],
 ['All or Nothing','How much can a fill-or-kill buyer request?','Both offers must cover the full request before matching starts.'],
 ['The Spread','When does a new bid trade immediately?','Choose the bid price relative to the resting ask.'],
 ['The Opening Bell','Which instructions are accepted around a halt?','Orders enter a continuous book after an explicit resume.'],
 ['The Million-Event Challenge','Can a reproducible command stream preserve identical state in three matchers?','The native acceptance run compares each command across 1,000 sessions.'],
 ['Two Engines, One Market','Do intrusive links outperform a list for this workload?','Explore five paired measurements per engine and configuration.']
];
export async function lab(){
    main.innerHTML=head('Market laboratory','Run an experiment.','Change one instruction and inspect the consequences in an isolated market.')+'<div class="grid2"><section class="panel stack"><label>Experiment<select id="scenario">'+scenarios.map((s,i)=>'<option value="'+i+'">'+s[0]+'</option>').join('')+'</select></label><h2 id="question"></h2><p id="method"></p><div id="controls"></div><div id="outcome" role="status"></div></section><aside class="panel stack"><h3>Market anatomy</h3><p>A bid is a standing offer to buy. An ask is an offer to sell. The spread is the best ask minus the best bid. Depth sums displayed shares at each price.</p><p>More aggressive orders can consume several levels. The difference between their average execution price and the initial quote measures slippage.</p><a href="'+repo+'/blob/main/docs/MATCHING.md">Read the exchange contract</a></aside></div>';
    const e=await matcher(await (await fetch('assets/matcher.wasm')).arrayBuffer());
    if(!$('scenario'))return;
    function select(){
        const i=+$('scenario').value;
        $('question').textContent=scenarios[i][1];$('method').textContent=scenarios[i][2];$('outcome').replaceChildren();
        if(i>=8){
            $('controls').innerHTML='<label>Command count<select id="blocks"><option value="10">10,000</option><option value="100">100,000</option><option value="1000">1,000,000</option></select></label><div class="toolbar"><button id="startTrial">Run WASM trial</button><button id="stopTrial" disabled>Stop</button><a href="#engine">Recorded native measurements</a></div>';
            $('startTrial').onclick=()=>{
                const holder=$('outcome'),start=$('startTrial'),end=$('stopTrial'),worker=new Worker(new URL('./trial-worker.js',import.meta.url),{type:'module'});
                start.disabled=true;end.disabled=false;holder.textContent='Computing…';
                function finish(){worker.terminate();start.disabled=false;end.disabled=true;window.removeEventListener('hashchange',finish);$('scenario')?.removeEventListener('change',finish);}
                window.addEventListener('hashchange',finish);$('scenario').addEventListener('change',finish);
                end.onclick=()=>{finish();holder.textContent='Trial stopped.';};
                const lines=[];
                worker.onmessage=({data:d})=>{
                    if(d.error){finish();holder.textContent=d.error;return;}
                    if(d.done){finish();return;}
                    if(d.progress){holder.textContent=lines.concat('Processed '+d.count.toLocaleString()+' commands…').join(' ');return;}
                    lines.push((d.mode===0?'Oracle + both queues':d.mode===1?'List nodes':'Intrusive links')+' · '+d.count.toLocaleString()+' commands in '+d.elapsed.toFixed(1)+' ms · '+(d.mode?d.fills.toLocaleString()+' executions.':'zero discrepancies.'));
                    holder.textContent=lines.join(' ');
                };
                worker.onerror=()=>{finish();holder.textContent='Trial worker unavailable.';};
                worker.postMessage({compare:i===9,blocks:+$('blocks').value});
            };return;
        }
        $('controls').innerHTML='<label>'+(i===6?'Bid price (cents)':'Incoming quantity')+'<input id="parameter" type="number" min="1" max="'+(i===6?20000:500)+'" value="'+(i===6?9999:32)+'"></label><div class="toolbar"><button id="run" class="primary">Run experiment</button><button id="clear">Reset</button></div>';
        function run(){
            if(!$('parameter').reportValidity())return;
            const q=+$('parameter').value;e.reset();let n=0;const events=[],results=[];
            const send=(op,id,side,p,qty,tif=0)=>{const f=e.submit([++n,op,id,side,p,qty,tif,0]);events.push(...f.events);results.push(f.result);return f;};
            if(i===7){send(4,0,0,0,0);send(0,9,1,999000,15);send(5,0,0,0,0);}
            send(0,1,1,1000000,i===2?100:20);if(i!==2)send(0,2,1,i===1?999900:i===3||i===4?1000100:1000000,20);
            if(i===3)send(0,3,1,1000200,20);if(i===4)send(2,1,1,0,0);
            const f=i===6?send(0,10,0,q*100,12):send(1,10,0,0,q,i===5?2:0);
            const trades=events.filter(e=>e.kind==='trade'),qty=trades.reduce((s,e)=>s+e.qty,0);
            $('outcome').innerHTML='<div class="stats"><div><small>Disposition</small><b>'+f.result+'</b></div><div><small>Filled</small><b>'+qty+' shares</b></div><div><small>VWAP</small><b>'+(qty?px(trades.reduce((s,e)=>s+e.qty*e.price,0)/qty):'—')+'</b></div></div><p>'+ (trades.length?trades.map(t=>'Maker '+t.other+' sold '+t.qty+' at '+px(t.price)).join('. ')+'.':'No executions.')+' '+f.book.reduce((s,o)=>s+o.shown,0)+' shares remain displayed.</p>'+(i===7?'<p>Order before resume: '+results[1]+'.</p>':'');
        }
        $('run').onclick=run;$('clear').onclick=select;run();
    }
    $('scenario').onchange=select;select();
}
export async function engine(){
    main.innerHTML=head('Engine room','Measuring the queue.','Compare native C++ queue implementations on identical command streams.')+'<section class="panel stack"><div class="formgrid"><label>Workload<select id="workload">'+['deep','aggressive','cancel','amend','sparse','mixed'].map(w=>'<option>'+w+'</option>').join('')+'</select></label><label>Commands per trial<select id="size"><option>10000</option><option>100000</option><option selected>1000000</option></select></label></div><div id="benchresult" aria-live="polite">Loading recorded trials…</div></section><div class="indexlinks"><a href="data/benchmark.json">Raw trial records</a><a href="'+repo+'/tree/main/perf">Scaling and serialization study</a><a href="data/runtimes.json">Native and WASM runs</a><a href="'+repo+'/blob/main/docs/BENCHMARKS.md">Methodology</a><a href="#network">Market Network</a></div>';
    const streamStudy=document.createElement('section');
    streamStudy.className='report';
    streamStudy.innerHTML='<div><h2>Keeping a book open</h2><p>At 8,192 resting orders the continuous native matcher processed a median 7.85 million commands per second. Each of five trials kept the same book open for 262,144 cancellations and placements.</p><p>With 512 resting orders and the same reset schedule, the original matcher was faster. The study breaks out the cost of archival, slot reuse and repeated setup.</p></div><a href="'+repo+'/blob/main/docs/CONTINUOUS.md">Read the sustained-operation comparison</a>';
    main.querySelector('.panel').before(streamStudy);
    const d=await (await fetch('data/benchmark.json')).json();if(!$('workload'))return;
    function draw(){
        const rows=d.runs.filter(r=>r.workload===$('workload').value && r.count===+$('size').value);
        const values=x=>[...x].sort((a,b)=>a-b)[2];
        const summary=['list','pool'].map(e=>{const group=rows.filter(r=>r.engine===e);return {e,rate:values(group.map(r=>r.commandsPerSecond)),p95:values(group.map(r=>r.p95ns)),fills:values(group.map(r=>r.executions))};});
        $('benchresult').innerHTML='<h3>Median across five trials</h3><div class="scroll"><table><thead><tr><th>FIFO storage</th><th>Commands/s</th><th>p95 (ns)</th><th>Executions</th></tr></thead><tbody>'+summary.map(s=>'<tr><td>'+(s.e==='list'?'List nodes':'Intrusive links')+'</td><td>'+Math.round(s.rate).toLocaleString()+'</td><td>'+s.p95+'</td><td>'+s.fills+'</td></tr>').join('')+'</tbody></table></div><p class="muted">'+esc(d.cpu)+' · '+esc(d.host)+' · single thread. Each trial repeats a 1,000-command stream in fresh books. Timing includes event creation and clock sampling.</p><details><summary>Inspect individual trials</summary><div class="scroll"><table><thead><tr><th>Seed</th><th>Queue</th><th>Commands/s</th><th>p50 ns</th><th>p95 ns</th><th>p99 ns</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.seed+'</td><td>'+r.engine+'</td><td>'+Math.round(r.commandsPerSecond).toLocaleString()+'</td><td>'+r.p50ns+'</td><td>'+r.p95ns+'</td><td>'+r.p99ns+'</td></tr>').join('')+'</tbody></table></div></details>';
    }
    $('size').onchange=$('workload').onchange=draw;draw();
    const advanced=document.createElement('section');main.append(advanced);
    const {renderPerformance}=await import('./performance-view.js');if(advanced.isConnected)await renderPerformance(advanced);
}
export async function journal(){
    main.innerHTML=head('Independent engineering studies','Research journal.','Read the research question, inspect the measured outcome, and reproduce each experiment.')+'<section id="papers"></section><div class="indexlinks"><a href="'+repo+'/blob/main/EVIDENCE.md">Evidence register</a><a href="'+repo+'/blob/main/DATA_MANIFEST.md">Dataset provenance</a><a href="'+repo+'/blob/main/STUDY_GUIDE.md">Developer curriculum</a></div>';
    const target=$('papers'),response=await fetch('data/journal.json');
    if(!response.ok)throw Error('Research journal unavailable');
    const reports=await response.json();
    const routes=['engine','replay','quant','strategy','derivatives','network','lab'];
    target.innerHTML=reports.map((r,i)=>'<details class="paper"><summary>'+esc(r.title)+'</summary><div class="papertext">'+r.content+'<p><a class="button" href="#'+routes[i]+'">Explore the experiment</a></p></div></details>').join('');
}
