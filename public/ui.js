export const main=document.getElementById('main'),dialog=document.getElementById('dialog');
export const $=(id)=>document.getElementById(id);
export const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const head=(kicker,title,description)=>'<section class="pagehead"><span class="eyebrow">'+kicker+'</span><h1>'+title+'</h1><p>'+description+'</p></section>';
export function modal(title,html){$('dialogtitle').textContent=title;$('dialogbody').innerHTML=html;if(!dialog.open)dialog.showModal();}
export function notice(s){const el=$('notice');if(el)el.textContent=s;}
export const repo='https://github.com/medhanshxverma/orderflow';
export function download(filename,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

