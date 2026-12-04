import * as S from './session.js';
const buy=document.querySelector('#consume'),reset=document.querySelector('#restart'),message=document.querySelector('#message'),queue=document.querySelector('#queue');
async function show(action){
    buy.disabled=reset.disabled=true;
    try{
        if(action==='reset')await S.restore([[1,0,41,1,1000100,18,0,0],[2,0,42,1,1000100,14,0,0],[3,0,43,1,1000100,12,0,0]]);
        else await S.submit(1,0,0,12);
        queue.replaceChildren();const offers=S.depth()[1][0]?.orders??[];
        for(const o of offers){const b=document.createElement('b');b.textContent=o.shown;b.style.flex=String(o.shown);b.title='Order '+o.id+', '+o.shown+' shares at 100.01';queue.append(b);}
        if(!offers.length)queue.textContent='The ask queue is empty.';
        const trades=S.state.events.filter(e=>e.kind==='trade');
        message.textContent=trades.length?trades.map(t=>'Filled '+t.qty+' against #'+t.other).join(' · ')+'.':'Three FIFO asks at $100.01. Front of queue on the left.';
        buy.disabled=!offers.length;reset.disabled=false;
    }catch(e){message.textContent='Engine unavailable: '+e.message;reset.disabled=false;}
}
buy.onclick=()=>show('buy');reset.onclick=()=>show('reset');show('reset');

