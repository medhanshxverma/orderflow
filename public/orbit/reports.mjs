import {safe} from './scene.mjs';
const repo='https://github.com/medhanshxverma/orderflow/blob/v0.3.0/';
export async function reports(root){
 const docs=await fetch(new URL('../data/orbit-reports.json',import.meta.url)).then(r=>r.json());
 root.innerHTML='<div class="orbit-reports">'+docs.map(d=>'<details><summary>'+safe(d.title)+'</summary><p>'+safe(d.question)+'</p><figure><img loading="lazy" src="'+safe(d.figure)+'" alt="'+safe(d.alt)+'"></figure><p>'+safe(d.result)+'</p><p>'+safe(d.limit)+'</p><a href="'+repo+d.path+'">Read methods, evidence and reproduction instructions ↗</a></details>').join('')+'</div>';
}
