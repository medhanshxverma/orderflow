const moduleReady=fetch(new URL('./assets/trials.wasm',import.meta.url)).then(r=>r.arrayBuffer()).then(bytes=>WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:new Proxy({},{get:()=>()=>{throw Error('Unexpected WASI operation')}})})).then(({instance:{exports:e}})=>{e._initialize();return e;});
onmessage=async({data:{compare,blocks}})=>{
    try{
        if(![10,100,1000].includes(blocks))throw Error('Unsupported trial length');
        const e=await moduleReady;
        for(const mode of compare?[1,2]:[0]){
            e.trial(mode,12345);let fills=0;const start=performance.now();
            for(let i=0;i<blocks;i++){
                const r=e.trial(mode,i);
                if(!mode&&r)throw Error('Mismatch in seed '+i+', command '+r);
                fills+=r;
                if(i%25===24)postMessage({progress:true,mode,count:(i+1)*1000});
            }
            postMessage({mode,count:blocks*1000,elapsed:performance.now()-start,fills});
        }
        postMessage({done:true});
    }catch(e){postMessage({error:e.message});}
};

