import {active,recording,context,execute} from './session.mjs';
import {scenarioNames} from './kernel-rules.mjs';
import {file} from './exports.mjs';
export async function commands(q,theme){
 const v=active()??(await recording()).view;
 const goto=(r,selection={})=>()=>{Object.assign(context,{event:'',order:'',participant:''},selection);location.hash=r;};
 const list=[['Switch to Midnight',()=>theme('dark')],['Switch to Daylight',()=>theme('light')],['Reset workspace layout',async()=>{const m=await import('./workspace.mjs');m.resetLayout();location.hash='theatre';}],['Enter exhibition mode',()=>{location.hash='theatre';window.dispatchEvent(new CustomEvent('orbit-exhibition'));}],['Export full checkpoint',async()=>file('orbit-checkpoint.json',JSON.stringify(await execute('snapshot')))]];
 for(const p of v.participants)list.push(['Inspect agent '+p.id+' · '+p.role,goto('theatre',{participant:p.id})]);
 for(const e of v.events.filter(e=>e.eventType==='trade'))list.push(['Inspect execution '+e.tradeId+' · '+e.venueId,goto('causal?event='+e.eventId,{event:e.eventId})]);
 for(const o of v.orders)list.push(['Find order '+o.id+' · '+o.participantId,goto('orbit-floor',{order:String(o.id),venue:o.venueId})]);
 for(const scenario of scenarioNames)list.push(['Launch '+scenario,async()=>{await execute('init',{config:{seed:v.seed,scenario},steps:1});location.hash='theatre';}]);
 return list.filter(([label])=>label.toLowerCase().includes(q.toLowerCase())).slice(0,24);
}
