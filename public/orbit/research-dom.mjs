const svgNS='http://www.w3.org/2000/svg'
export function el(tag,text=null,cls=''){
  const n=document.createElement(tag);if(text!==null)n.textContent=String(text);if(cls)n.className=cls;return n
}
export function btn(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b}
export function select(label,values,value,fn){
  const l=el('label',label),s=el('select')
  for(const v of values){const [key,name]=Array.isArray(v)?v:[v,v],o=el('option',name);o.value=key;s.append(o)}
  s.value=String(value);s.onchange=()=>fn(s.value);l.append(s);return l
}
export function number(label,value,min,max,step,fn){
  const l=el('label',label),n=el('input');Object.assign(n,{type:'number',value,min,max,step});n.onchange=()=>fn(n.valueAsNumber);l.append(n);return l
}
export function wrap(cls,...children){const n=el('div',null,cls);n.append(...children);return n}
export function table(headings,rows){
  const t=el('table'),h=el('thead'),hr=el('tr'),body=el('tbody')
  for(const text of headings){const cell=el('th',text);cell.scope='col';hr.append(cell)}
  h.append(hr);t.append(h,body)
  for(const row of rows){const tr=el('tr');for(const item of row)tr.append(el('td',item??'—'));body.append(tr)}
  return wrap('r-table-wrap',t)
}
export function section(title,...content){const s=el('section',null,'r-box');s.append(el('h2',title),...content);return s}
export function details(title,...children){const d=el('details');d.append(el('summary',title),...children);return d}
export const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—'
export function download(name,content,type='application/json'){
  const blob=new Blob([content],{type}),a=el('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)
}
export function rangeChart(rows,unit){
  const svg=document.createElementNS(svgNS,'svg'),height=64+rows.length*42
  svg.setAttribute('viewBox',`0 0 570 ${height}`);svg.setAttribute('class','r-chart')
  svg.setAttribute('role','img');svg.setAttribute('aria-label','Mean and observed range, '+unit+'. Numerical values in accompanying table.')
  const append=(type,attr,text)=>{const n=document.createElementNS(svgNS,type);for(const [k,v] of Object.entries(attr))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;svg.append(n);return n}
  const values=rows.flatMap(r=>[r.min,r.max]).filter(Number.isFinite)
  const lo=Math.min(0,...values),hi=Math.max(0,...values),span=hi-lo||1
  const x=n=>125+430*(n-lo)/span
  for(let i=0;i<=4;i++){const n=lo+span*i/4;append('line',{x1:x(n),x2:x(n),y1:12,y2:height-33});append('text',{x:x(n),y:height-12,'text-anchor':i===4?'end':'middle'},fmt(n,2))}
  rows.forEach((r,i)=>{const y=28+i*42;append('text',{x:2,y:y+4},r.label);if(!r.n)return;append('line',{x1:x(r.min),x2:x(r.max),y1:y,y2:y,class:'r-bar'});append('circle',{cx:x(r.mean),cy:y,r:5,class:'r-dot'})})
  return svg
}
export function exportChart(svg,title){
  const copy=svg.cloneNode(true);copy.setAttribute('xmlns',svgNS);copy.setAttribute('fill','#dfe9ff');copy.setAttribute('style','background:#151b29;color:#f1f3fa')
  const titleEl=document.createElementNS(svgNS,'title');titleEl.textContent=title;copy.prepend(titleEl)
  const [x,y,width,height]=svg.getAttribute('viewBox').split(/\s+/).map(Number)
  const caption=document.createElementNS(svgNS,'text');caption.setAttribute('x',4);caption.setAttribute('y',height+12)
  const lines=title.match(/.{1,75}(?:\s|$)|\S+/g)??[title]
  for(let i=0;i<lines.length;i++){const line=document.createElementNS(svgNS,'tspan');line.setAttribute('x',4);line.setAttribute('dy',i?14:0);line.textContent=lines[i].trim();caption.append(line)}
  copy.setAttribute('viewBox',[x,y,width,height+18+14*lines.length].join(' '));copy.append(caption)
  for(const n of copy.querySelectorAll('text')){n.setAttribute('fill','#f1f3fa');n.setAttribute('font-size','12');n.setAttribute('font-family','monospace')}
  for(const n of copy.querySelectorAll('line')){n.setAttribute('stroke',n.classList.contains('r-bar')?'#e7ad86':'#45516c');n.setAttribute('stroke-width',n.classList.contains('r-bar')?4:1)}
  for(const n of copy.querySelectorAll('circle'))n.setAttribute('fill','#a5c6fc')
  return new XMLSerializer().serializeToString(copy)
}
export async function exportPng(svg,title){
  const copy=exportChart(svg,title),serialized=new Blob([copy],{type:'image/svg+xml;charset=utf-8'}),src=URL.createObjectURL(serialized)
  try{
    const image=new Image();image.src=src;await image.decode()
    const bounds=copy.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number),canvas=document.createElement('canvas')
    canvas.width=bounds[2]*2;canvas.height=bounds[3]*2
    const ctx=canvas.getContext('2d');ctx.fillStyle='#151b29';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw Error('PNG conversion unavailable')
    download('orderflow-figure.png',png,'image/png')
  }finally{URL.revokeObjectURL(src)}
}
export function graphDrawing(graph,types,onPick){
  const svg=document.createElementNS(svgNS,'svg'),nodes=graph.nodes
  const ordered=[],used=new Set(),walk=id=>{while(id&&!used.has(id)){used.add(id);const n=nodes.find(v=>v.id===id);if(!n)break;ordered.push(n);id=graph.edges.find(([a])=>a===id)?.[1]}}
  walk(nodes.find(n=>n.type==='market')?.id);for(const n of nodes)walk(n.id)
  const cols=3,w=168,h=64,H=Math.max(86,Math.ceil(nodes.length/cols)*h+18)
  svg.setAttribute('viewBox','0 0 504 '+H);svg.classList.add('r-strategy-graph');svg.setAttribute('aria-label','Editable strategy path. Use the node selector below for keyboard access.')
  const pos=new Map(ordered.map((n,i)=>[n.id,{x:8+(Math.floor(i/cols)%2===0?i%cols:cols-1-i%cols)*w,y:6+Math.floor(i/cols)*h}]))
  const make=(tag,attrs,text)=>{const n=document.createElementNS(svgNS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n}
  for(const [a,b] of graph.edges){
    const x=pos.get(a),y=pos.get(b);if(!x||!y)continue
    const vertical=x.y!==y.y,start=vertical?[x.x+74,x.y+44]:[x.x+(x.x<y.x?145:0),x.y+23],end=vertical?[y.x+74,y.y]:[y.x+(x.x<y.x?0:145),y.y+23]
    svg.append(make('line',{x1:start[0],y1:start[1],x2:end[0],y2:end[1],stroke:'var(--r-copper)','stroke-width':2}))
  }
  for(const n of ordered){
    const {x,y}=pos.get(n.id),g=make('g',{'data-node':n.id,cursor:'pointer'})
    g.append(make('rect',{x,y,width:145,height:44,rx:4,fill:'var(--r-surface)',stroke:'var(--r-blue)'}),
      make('text',{x:x+7,y:y+17,'font-size':12,fill:'currentColor'},types[n.type].label),
      make('text',{x:x+7,y:y+33,'font-size':10,fill:'var(--r-soft)'},n.id+' · '+(types[n.type].output??'result')))
    g.onclick=()=>onPick(n.id);svg.append(g)
  }
  return svg
}
