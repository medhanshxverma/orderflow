import {readFileSync,writeFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {landing} from '../public/landing.js';
import {drawing} from '../public/floor-art.js';
import {matcher} from '../public/engine-api.js';
import {seeded,px,depth,stats} from '../public/session.js';
const path=new URL('../public/index.html',import.meta.url);
const {document}=parseHTML('<html><body>'+landing()+'</body></html>');
globalThis.document=document;
const engine=await matcher(readFileSync(new URL('../public/assets/matcher.wasm',import.meta.url)));
let book;
for(const command of seeded())book=engine.submit(command).book;
const diagram=document.querySelector('#diagram');
diagram.dataset.opening='true';
diagram.append(drawing(book,()=>{}));
document.querySelector('#caption').textContent='Spread '+px(stats(book).spread)+' · '+book.length+' resting';
document.querySelector('#quick').removeAttribute('disabled');
for(const level of depth(book).flat()) for(const o of level.orders){
    const option=document.createElement('option');option.value=o.id;
    option.textContent=(o.side?'Ask ':'Bid ')+px(o.price)+' · #'+o.id+' · '+o.shown+' shares';
    document.querySelector('#floororder').append(option);
}
const html=readFileSync(path,'utf8');
writeFileSync(path,html.replace(/(<main id="main" tabindex="-1">)[\s\S]*?(<\/main>)/,(_,a,b)=>a+document.body.innerHTML+b));
