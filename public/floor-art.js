import {depth,px} from './session.js';
const svgNS='http://www.w3.org/2000/svg';
function node(name,attrs={},content){const el=document.createElementNS(svgNS,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(content!=null)el.textContent=content;return el;}
export function drawing(book,inspect,aggregate=false,recent=[]){
    const svg=node('svg',{viewBox:'0 0 620 324',role:'group','aria-label':'Matching Floor. Each column is a price level. Select a block to inspect its resting order.'});
    const id='hatch'+Math.random().toString(36).slice(2,9);
    const defs=node('defs'),pat=node('pattern',{id,width:5,height:5,patternUnits:'userSpaceOnUse'});pat.append(node('path',{d:'M-1 1L1 -1M0 5L5 0M4 6L6 4',stroke:'currentColor','stroke-opacity':'.28','stroke-width':'.65'}));defs.append(pat);svg.append(defs);
    // Orthographic projection of the queue, with price left-to-right and time receding.
    const point=(x,y,z=0)=>[51+x+y*.58,232-y*.44-z];
    const points=a=>a.map(p=>p.join(',')).join(' ');
    const poly=(parent,a,fill,more={})=>parent.append(node('polygon',{points:points(a),fill,...more}));
    function line(a,b,attrs={}){svg.append(node('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'var(--grid)','stroke-width':'.8',...attrs}));}
    function label(x,y,s,attrs={}){svg.append(node('text',{x,y,fill:'var(--muted)','font-family':'Plex,monospace','font-size':11,...attrs},s));}
    for(let y=0;y<=160;y+=10)line(point(0,y),point(459,y),{opacity:y%40===0?'1':'.58'});
    for(let x=0;x<=456;x+=12)line(point(x,0),point(x,160),{opacity:x%48===0?'1':'.55'});
    line(point(232,-20),point(232,184),{stroke:'var(--brass)','stroke-width':1.2,'stroke-dasharray':'4 4'});
    const halves=depth(book);const levels=[...halves[0].slice(0,3).reverse().map((l,i,ar)=>[l,(3-ar.length+i)*76,0]),...halves[1].slice(0,3).map((l,i)=>[l,250+i*76,1])];
    const tiles=[];
    for(const [level,x,side] of levels){
        const arr=aggregate?[{id:null,shown:level.qty}]:level.orders.slice(0,6);
        for(let j=0;j<arr.length;j++){
            const o=arr[j],y=6+j*24,h=Math.min(108,12+o.shown*(aggregate?.77:1.8)),w=50,d=18;
            tiles.push({x:x+6,y,h,w,d,o,side,level});
        }
        const p=point(x+32,-22);label(p[0],p[1]+10,px(level.price),{'text-anchor':'middle','font-size':12,fill:'var(--ink)'});
    }
    tiles.sort((a,b)=>b.y-a.y||a.x-b.x);
    for(const {x,y,h,w,d,o,side,level} of tiles){
        const g=node('g',o.id?{tabindex:0,role:'button','data-order':o.id,'aria-label':(side?'Ask ':'Bid ')+o.id+', '+o.shown+' at '+px(level.price)}:{});
        const front=[point(x,y),point(x+w,y),point(x+w,y,h),point(x,y,h)];
        const top=[point(x,y,h),point(x+w,y,h),point(x+w,y+d,h),point(x,y+d,h)];
        const right=[point(x+w,y),point(x+w,y+d),point(x+w,y+d,h),point(x+w,y,h)];
        if(o.id && recent.some(e=>e.kind==='trade' && (e.id===o.id||e.other===o.id)))g.setAttribute('class','filled-block');
        g.append(node('title',{},o.id?'Order '+o.id+' · '+o.shown+' shares':'Aggregate · '+o.shown+' shares'));
        const stroke={stroke:'var(--ink)','stroke-width':.8,'stroke-linejoin':'round'};
        poly(g,front,side?'#bb826b':'#709276',stroke);poly(g,right,side?'#936957':'#4d715b',stroke);poly(g,top,side?'var(--topask)':'var(--topbid)',stroke);poly(g,side?front:right,'url(#'+id+')');
        if(o.id){g.onclick=()=>inspect(o.id);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(o.id)}};}
        svg.append(g);
    }
    for(const side of [0,1]){
        const best=halves[side][0];if(!best)continue;
        const x=side?375:143,y=side?88:72;
        label(x,y,side?'BEST ASK':'BEST BID',{'font-size':10,'letter-spacing':1.5});
        label(x,y+16,px(best.price)+' / '+best.qty+' sh',{'font-size':12,fill:'var(--ink)'});
        const target=point(side?281:181,12, Math.min(108,12+(aggregate?best.qty*.77:best.orders[0].shown*1.8)));
        svg.append(node('path',{d:'M '+(x+37)+' '+(y+22)+' L '+(x+37)+' '+(y+30)+' L '+target[0]+' '+(target[1]-7),fill:'none',stroke:'var(--muted)','stroke-width':'.75','stroke-dasharray':'2 3'}));
    }
    line([58,275],[262,275]);line([318,275],[521,275]);
    label(157,295,'BID QUEUES',{'text-anchor':'middle',fill:'var(--bid)','letter-spacing':2});
    label(420,295,'ASK QUEUES',{'text-anchor':'middle',fill:'var(--ask)','letter-spacing':2});
    label(34,34,'OFX / SYNTHETIC',{'letter-spacing':1.2});label(586,34,aggregate?'AGGREGATE DEPTH':'PRICE × FIFO',{'text-anchor':'end','letter-spacing':1.2});
    return svg;
}
export function glyph(kind){
    const paths={exchange:'M4 29h11V18H4z M19 29h11V9H19z M34 29h11V16H34z M49 29h11V4H49z',replay:'M3 28h8v-6h9v-7h9V8h9v9h9v5h12 M3 33h58 M3 12h8V8h9V4',lab:'M3 28l10-13 10 7 10-16 12 12 14-13 M3 33h58 M17 32v-3m14 3v-3m14 3v-3'};
    return '<svg aria-hidden="true" class="glyph" viewBox="0 0 65 38"><path d="'+paths[kind]+'" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
}

