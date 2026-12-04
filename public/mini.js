// The opening queue is the same fixture used by the public native/WASM checks.
// The first action creates one independent worker and replays the fixture.
const opening=[[1,0,41,1,1000100,18,0,0],[2,0,42,1,1000100,14,0,0],[3,0,43,1,1000100,12,0,0]];
const buy=document.querySelector('#consume'), reset=document.querySelector('#restart');
const message=document.querySelector('#message'), queue=document.querySelector('#queue');
let session;
async function show(action){
    buy.disabled=reset.disabled=true;
    message.textContent='Opening the matching engine…';
    try{
        session??=await import('./session.js');
        if(action==='reset'||!session.initialized) await session.restore(opening);
        if(action==='buy') await session.submit(1,0,0,12);
        queue.replaceChildren();
        const offers=session.depth()[1][0]?.orders??[];
        for(const order of offers){
            const block=document.createElement('b');
            block.textContent=order.shown;block.style.flex=String(order.shown);
            block.title='Order '+order.id+', '+order.shown+' shares at 100.01';
            queue.append(block);
        }
        for(const dot of document.querySelectorAll('[data-oid]')){const resting=offers.find(o=>String(o.id)===dot.dataset.oid);dot.setAttribute('r',resting?String(2+Math.sqrt(resting.shown)):0);}
        document.getElementById('mini-orbits').setAttribute('aria-label',offers.length+' resting orders on OFX. Dot area scales with remaining shares.');
        if(!offers.length)queue.textContent='The ask queue is empty.';
        const trades=session.state.events.filter(e=>e.kind==='trade');
        message.textContent=trades.length?trades.map(t=>'Filled '+t.qty+' against #'+t.other).join(' · ')+'.':'Three FIFO asks at $100.01. Front of queue on the left.';
        buy.disabled=!offers.length;
    }catch(e){
        message.textContent='Could not complete the action. Reset the queue to try again.';
    }finally{reset.disabled=false;}
}
buy.onclick=()=>show('buy');
reset.onclick=()=>show('reset');
