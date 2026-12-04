import {matcher} from "./engine-api.js";
import {seeded} from "./session.js";
import {DeskLedger} from "./desk-ledger.js";

const engine = fetch(new URL("./assets/matcher.wasm",import.meta.url)).then(response=>{
    if(!response.ok)throw Error("Unable to load the matcher.");
    return response.arrayBuffer();
}).then(matcher);
let desk;
self.onmessage=async({data:{id,action,args=[]}})=>{
    try{
        const instance=await engine;
        if (!desk || action==="reset") desk=new DeskLedger(instance,seeded());
        if(action==="halt"){desk.halted=!desk.halted;desk.previewed=null;}
        if(action==="discard") desk.previewed=null;
        const state=["review","confirm","cancel","step"].includes(action) ? desk[action](...args) : desk.state();
        self.postMessage({id,state});
    }catch(err){self.postMessage({id,error:err.message});}
};
