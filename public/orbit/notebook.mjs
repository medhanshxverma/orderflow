import {safe,rows} from './scene.mjs';
import {file} from './exports.mjs';
const key='orderflow.orbit.notebook.v1';
function read(){const raw=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(raw))throw Error('Invalid local notebook');return raw;}
function write(records){const raw=JSON.stringify(records);if(raw.length>3700000||records.length>35)throw Error('Guest notebook capacity reached. Export and remove an entry before saving.');localStorage.setItem(key,raw);}
function valid(r){return r&&r.version===1&&typeof r.id==='string'&&typeof r.title==='string'&&r.title.length<=150&&typeof r.notes==='string'&&r.notes.length<=8000&&r.source==='synthetic'&&r.configuration&&typeof r.configuration==='object';}
export function saveEvidence(input){
 const entry={version:1,id:crypto.randomUUID(),created:new Date().toISOString(),title:String(input.title||'Market experiment').slice(0,150),kind:input.kind??'session',source:'synthetic',edition:'v0.3.0',question:String(input.question??''),configuration:input.configuration??{},summary:input.summary??{},notes:'',bookmarked:false,checkpoint:input.checkpoint??null,eventIds:input.eventIds??[],session:input.session??null,branch:input.branch??null,assumptions:'OrderFlow simulated participants and integer prices. Simulated time in ms.',limitations:'A seeded experiment describes its configured market rules.',reproduce:input.reproduce??'Restore the attached checkpoint or rerun the exported experiment configuration.'};
 const records=read();write([entry,...records]);return entry.id;
}
export function notebook(root,api){
 let filter='',only=false;
 function render(){
  const records=read(),list=records.filter(r=>(!only||r.bookmarked)&&(r.title+' '+r.notes+' '+r.question).toLowerCase().includes(filter.toLowerCase()));
  root.innerHTML='<p>Guest experiments are stored in this browser. Export a bundle to move it to another device.</p><form id="nb-create" class="orbit-forms"><label>Title<input name="title" maxlength="150" required value="Market session"></label><label>Research question<input name="question" maxlength="300" required placeholder="What changed after the opening?"></label><button>Save current checkpoint</button></form><div class="orbit-tools"><label>Search entries<input id="nb-search" value="'+safe(filter)+'"></label><label><input type="checkbox" id="nb-only" '+(only?'checked':'')+'> Bookmarked</label><label>Import bundle<input id="nb-import" type="file" accept=".json"></label></div><p role="status" id="nb-status"></p><div id="nb-list"></div>';
  const target=root.querySelector('#nb-list');target.innerHTML=list.length?list.map(r=>'<details><summary>'+safe(r.title)+' · '+safe(r.kind)+(r.bookmarked?' ★':'')+'</summary><p>'+safe(r.question)+'</p><p class="tech">'+safe(r.session??'Independent experiment')+' · '+safe(r.branch??'recorded configuration')+'</p><label>Notes<textarea maxlength="8000" data-notes="'+safe(r.id)+'">'+safe(r.notes)+'</textarea></label><div class="orbit-tools">'+['Bookmark','Duplicate','Export','Compare','Remove',...(r.checkpoint?['Restore']:[])].map(action=>'<button data-entry="'+safe(r.id)+'" data-do="'+action+'">'+action+'</button>').join('')+'</div><details><summary>Configuration, source and results</summary><pre>'+safe(JSON.stringify({configuration:r.configuration,results:r.summary,assumptions:r.assumptions,limitations:r.limitations,reproduce:r.reproduce},null,2))+'</pre></details></details>').join(''):'<p>No matching entries.</p>';
  const message=t=>{root.querySelector('#nb-status').textContent=t;};
  root.querySelector('#nb-create').onsubmit=async e=>{e.preventDefault();try{const f=e.target.elements,v=await api.open(),cp=await api.checkpoint();saveEvidence({title:f.title.value,question:f.question.value,configuration:v.config,summary:v.metrics,checkpoint:cp,eventIds:v.events.map(x=>x.eventId),session:v.sessionId,branch:v.branchId});render();message('Checkpoint saved.');}catch(e){message(e.message);}};
  root.querySelector('#nb-search').oninput=e=>{filter=e.target.value;render();const field=root.querySelector('#nb-search');field.focus();field.setSelectionRange(filter.length,filter.length);};
  root.querySelector('#nb-only').onchange=e=>{only=e.target.checked;render();};
  root.querySelector('#nb-import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>3800000)throw Error('File exceeds guest limit');const r=JSON.parse(await f.text());if(!valid(r))throw Error('Invalid Orbit notebook record');write([{...r,id:crypto.randomUUID()},...read()]);render();message('Imported guest entry.');}catch(e){message(e.message);}};
  target.onchange=e=>{if(!e.target.dataset.notes)return;try{const list=read();list.find(r=>r.id===e.target.dataset.notes).notes=e.target.value;write(list);message('Notes saved.');}catch(err){message(err.message);}};
  target.onclick=async e=>{const id=e.target.dataset.entry;if(!id)return;try{const records=read(),r=records.find(x=>x.id===id);switch(e.target.dataset.do){
   case 'Export':return file('orderflow-notebook-'+r.id+'.json',JSON.stringify(r,null,2));
   case 'Restore':await api.restore(r.checkpoint);location.hash='time';return;
   case 'Bookmark':r.bookmarked=!r.bookmarked;break;
   case 'Duplicate':records.unshift({...r,id:crypto.randomUUID(),title:('Copy of '+r.title).slice(0,150)});break;
   case 'Remove':if(!confirm('Remove this entry from this browser?'))return;records.splice(records.indexOf(r),1);break;
   case 'Compare':{const candidates=records.filter(x=>x.id!==id);if(!candidates.length){message('Save a second entry to compare.');return;}const pick=document.createElement('select');pick.setAttribute('aria-label','Comparison entry');for(const x of candidates)pick.add(new Option(x.title,x.id));const out=document.createElement('div');const show=()=>{const other=candidates.find(x=>x.id===pick.value);out.innerHTML=rows(['Field',r.title,other.title],['session','branch','configuration','summary'].map(k=>[k,JSON.stringify(r[k]),JSON.stringify(other[k])]));};pick.onchange=show;target.append(pick,out);show();return;}
   }write(records);render();}catch(err){message(err.message);}};
 }render();
}
