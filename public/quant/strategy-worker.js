import {matcher} from '../engine-api.js';
import {runExchange} from './exchange-run.mjs';
let engine;
self.onmessage=async({data})=>{
  try{
    if(!engine) {
      const resp=await fetch(new URL('../assets/matcher.wasm',import.meta.url));
      if(!resp.ok)throw Error('C++ engine unavailable');
      engine=await matcher(await resp.arrayBuffer());
    }
    self.postMessage({value:runExchange(engine,data)});
  }catch(e){self.postMessage({error:e.message});}
};
