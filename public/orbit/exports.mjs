export function file(name,content,type='application/json'){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const quote=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
export async function exportView(type,v,svg){
 const stem='orderflow-'+v.sessionId+'-'+v.branchId+'-'+v.steps,caption='Synthetic ORB · seed '+v.seed+' · '+v.branchId+' · '+v.time+' simulated ms. Prices in USD × 10,000. Schematic distance is not latency.';
 const artifact={edition:'v0.3.0',source:'OrderFlow synthetic discrete-event simulation',caption,configuration:v.config,session:v.sessionId,branch:v.branchId,simTimeMs:v.time,steps:v.steps,metrics:v.metrics,eventWindow:v.events};
 if(type==='json')return file(stem+'.json',JSON.stringify(artifact,null,2));
 if(type==='md')return file(stem+'.md','# OrderFlow session\n\n'+caption+'\n\n'+v.metrics.trades+' trades for '+v.metrics.volume+' shares at step '+v.steps+'.\n\nMatching and agent behavior are synthetic. The event sample contains '+v.events.length+' records.\n\n```json\n'+JSON.stringify(v.config,null,2)+'\n```\n','text/markdown');
 if(type==='csv'){const keys=['eventId','simTime','eventType','participantId','venueId','price','quantity','orderId','tradeId','parentEventIds'];return file(stem+'.csv',[keys,...v.events.map(e=>keys.map(k=>e[k]))].map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv');}
 if(!svg)throw Error('Choose a view containing a figure.');
 const copy=svg.cloneNode(true),a=[svg,...svg.querySelectorAll('*')],b=[copy,...copy.querySelectorAll('*')];
 for(let i=0;i<a.length;i++){const css=getComputedStyle(a[i]);for(const key of ['fill','stroke','stroke-width','font-family','font-weight','font-size','text-anchor','paint-order','opacity','color'])b[i].style.setProperty(key,css.getPropertyValue(key));}
 copy.setAttribute('xmlns','http://www.w3.org/2000/svg');const box=svg.viewBox.baseVal;const width=box.width||680,height=box.height||420;
 copy.setAttribute('width',width);copy.setAttribute('height',height+36);copy.setAttribute('viewBox',[box.x,box.y,width,height+36].join(' '));
 const ns='http://www.w3.org/2000/svg',bg=document.createElementNS(ns,'rect');bg.setAttribute('width','100%');bg.setAttribute('height','100%');bg.setAttribute('fill',getComputedStyle(document.body).backgroundColor);copy.prepend(bg);const metadata=document.createElementNS(ns,'metadata');metadata.textContent=JSON.stringify({...artifact,eventWindow:undefined});copy.prepend(metadata);
 const label=document.createElementNS(ns,'text');label.setAttribute('x','5');label.setAttribute('y',height+18);label.setAttribute('font-size','9');label.setAttribute('fill',getComputedStyle(document.body).color);label.textContent=caption;copy.append(label);
 const raw=new XMLSerializer().serializeToString(copy);
 if(type==='svg')return file(stem+'.svg',raw,'image/svg+xml');
 const img=new Image(),url=URL.createObjectURL(new Blob([raw],{type:'image/svg+xml'}));try{img.src=url;await img.decode();const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=(height+36)*2;canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve));if(!blob)throw Error('PNG encoding failed');file(stem+'.png',blob,'image/png');}finally{URL.revokeObjectURL(url);}
}
