// The coordinate system is schematic. Rings group actors, while edges require a recorded event.
export const safe = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money = value => value == null ? '—' : (Number(value)/10000).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
export const units = value => value == null ? '—' : Number(value).toLocaleString('en-US');
const inks=['var(--ice)','var(--teal)','var(--peach)','var(--lav)','var(--ink)'];
function pos(angle,radius){
 const a=angle*Math.PI/180,x=Math.cos(a)*radius,y=Math.sin(a)*radius*.52,t=-.29;
 return [340+x*Math.cos(t)-y*Math.sin(t),211+x*Math.sin(t)+y*Math.cos(t)];
}
function roleShape(i,x,y,r){
 if(i===3)return '<path d="M'+x+' '+(y-r)+'l'+r+' '+r+' -'+r+' '+r+' -'+r+' -'+r+'z"/>';
 if(i===4)return '<rect x="'+(x-r*.8)+'" y="'+(y-r*.8)+'" width="'+r*1.6+'" height="'+r*1.6+'" rx="2"/>';
 return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
}
export function orbitScene(v,{participant='',venue='OFX',detail=1,category='',pan=0,animated=false,offsetX=0,offsetY=0}={}){
 const events=v.events??[],all=v.participants??[],venues=v.venues??[];
 const placed=all.map((p,i)=>({p,i,xy:pos([193,30,222,329,74,152,270,5,119,308][i%10]+pan,[263,293,202,185,266,208,249,295,276,300][i%10])})).filter(({p})=>detail<3||!category||p.role===category||p.id===participant);
 const centers=new Map(venues.map((p,i)=>[p.id,i===0?[340,211]:pos(i===1?159:345,134)]));
 const channels=['router','consolidator','clearing','auction','publisher','reference-process'];
 const observed=new Set(events.flatMap(e=>[e.source,e.destination]));
 const relays=channels.map((id,i)=>[id,pos([235,58,102,184,316,16][i]+pan,[138,192,137,113,260,225][i])]).filter(([id])=>observed.has(id));
 const points=new Map([...placed.map(({p,xy})=>[p.id,xy]),...centers,...relays]);
 const links=new Map();
 for(const e of events){
   let a=e.source,b=e.destination;
   
   if(!points.has(a)||!points.has(b)||a===b)continue;
   if(detail>=2 && centers.has(a)&&a!==venue || detail>=2&&centers.has(b)&&b!==venue)continue;
   const key=a+'|'+b;
   links.set(key,{a,b,e,n:(links.get(key)?.n??0)+1});
 }
 const ring=[87,146,211,264,310].map(r=>'<ellipse cx="340" cy="211" rx="'+r+'" ry="'+(r*.52)+'" transform="rotate(-16.6 340 211)" fill="none" stroke="var(--orbit-line)" stroke-width="1.2"/>').join('');
 const ranked=[...links.values()].sort((a,b)=>a.e.simTime-b.e.simTime);
 const marks=[];
 const paths=ranked.map(({a,b,e},i)=>{
   const [x,y]=points.get(a),[u,w]=points.get(b),k=centers.has(a)?.17:-.17;
   const d='M'+x+' '+y+' Q'+((x+u)/2+(w-y)*k)+' '+((y+w)/2-(u-x)*k)+' '+u+' '+w;
   const active=participant?(a===participant||b===participant):i>=ranked.length-6;
   const list=events.filter(ev=>ev.source===a&&ev.destination===b).slice(-2);
   list.forEach((m,j)=>{const t=.27+.20*j+(i%4)*.071,f=1-t,cx=(x+u)/2+(w-y)*k,cy=(y+w)/2-(u-x)*k;
    marks.push('<circle data-ev="'+safe(m.eventId)+'" cx="'+(f*f*x+2*t*f*cx+t*t*u)+'" cy="'+(f*f*y+2*t*f*cy+t*t*w)+'" r="'+(active?4.5:3.2)+'" fill="'+inks[(i+j)%5]+'" opacity=".86"><title>'+safe(m.eventType+' · '+m.eventId)+'</title></circle>');});
   if(animated&&active&&i===ranked.length-1)marks.push('<circle r="4.4" fill="var(--peach)"><title>'+safe(e.eventId+' · '+e.eventType)+'</title><animateMotion dur=".45s" path="'+d+'" repeatCount="1" fill="freeze"/></circle>');
   return '<path d="'+d+'" fill="none" stroke="'+(active?inks[i%3]:'var(--orbit-line)')+'" stroke-width="'+(active?2.4:1.2)+'" opacity="'+(active?.93:.75)+'"><title>'+safe(e.eventId+' · '+e.eventType)+'</title></path>';
 }).join('');
 const node=placed.map(({p,i,xy:[x,y]})=>{
   const group=p.role==='market maker'||p.id.startsWith('maker')?0:p.id==='human'?4:p.id==='research'?3:i%5;
   const count=events.filter(e=>e.participantId===p.id).length;
   const r=6+Math.min(6,Math.sqrt(count)/2);
   return '<g class="orb-target" data-part="'+safe(p.id)+'" tabindex="0" role="button" aria-label="Inspect '+safe(p.id)+'"><title>'+safe(p.id+' · '+p.role+' · '+count+' events')+'</title><circle class="orb-hit" cx="'+x+'" cy="'+y+'" r="18"/><g fill="'+inks[group]+'">'+roleShape(group,x,y,r)+'</g>'+((detail>1||p.id===participant||i===0||i===6)?'<text x="'+x+'" y="'+(y+(y<200?-19:24))+'" class="orbit-label" text-anchor="middle">'+safe(p.id)+'</text>':'')+'</g>';
 }).join('');
 const stations=relays.map(([id,[x,y]])=>'<g><title>'+safe(id)+' · recorded message endpoint</title><circle cx="'+x+'" cy="'+y+'" r="5" fill="var(--paper)" stroke="var(--lav)" stroke-width="1.7"/>'+(detail>=2?'<text x="'+x+'" y="'+(y-10)+'" class="orbit-label" text-anchor="middle">'+safe(id)+'</text>':'')+'</g>').join('');
 const hubs=[...centers].map(([id,[x,y]],i)=>'<g data-venue="'+safe(id)+'" class="orb-target" tabindex="0" role="button" aria-label="Inspect venue '+safe(id)+'"><circle cx="'+x+'" cy="'+y+'" r="'+(i?17:54)+'" fill="var(--panel)" stroke="'+(i?'var(--orbit-line)':'var(--ice)')+'" stroke-width="'+(i?1.6:2.7)+'"/>'+(i?'':'<circle cx="340" cy="211" r="43" fill="none" stroke="var(--ice)" opacity=".48"/><text x="340" y="206" class="hub-cap" text-anchor="middle">EXCHANGE</text>')+'<text text-anchor="middle" class="'+(i?'orbit-label':'hub-type')+'" x="'+x+'" y="'+(y+(i?4:20))+'">'+safe(id)+'</text></g>').join('');
 return '<svg class="orbit-scene" xmlns="http://www.w3.org/2000/svg" viewBox="'+Number(offsetX)+' '+Number(offsetY)+' 680 420" role="group" aria-label="Synthetic market network. Select a participant or venue to inspect its recorded activity.">'+ring+paths+marks.join('')+stations+node+hubs+'</svg>';
}
export function rows(headers,body){
 return '<div class="orbit-scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+safe(h)+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(x=>'<td>'+safe(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
export function spark(values,label,color='var(--ice)'){
 const numbers=values.filter(Number.isFinite);if(!numbers.length)return '<p>No observations for '+safe(label)+'.</p>';
 const min=Math.min(...numbers),max=Math.max(...numbers);let last=false,d='';
 values.forEach((v,i)=>{if(!Number.isFinite(v)){last=false;return;}d+=(last?' L':' M')+(12+i*376/Math.max(1,values.length-1))+' '+(102-(v-min)*83/Math.max(1,max-min));last=true;});
 return '<svg class="orbit-chart" viewBox="0 0 400 122" role="img" aria-label="'+safe(label+' from '+min+' to '+max)+'"><path d="M10 103H390 M10 60H390 M10 18H390" stroke="var(--line)" opacity=".55"/><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2.8"/></svg>';
}
