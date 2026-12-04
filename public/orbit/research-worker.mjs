import {matcher} from '../engine-api.js'
import {runResearch} from './research-run.mjs'
let bytes
self.onmessage=async({data})=>{
  try{
    if(!bytes){
      const response=await fetch(new URL('../assets/matcher.wasm',import.meta.url))
      if(!response.ok)throw Error('WASM matcher unavailable')
      bytes=await response.arrayBuffer()
    }
    const result=await runResearch(data,()=>matcher(bytes),progress=>self.postMessage({progress}))
    self.postMessage({result})
  }catch(error){self.postMessage({error:error.message})}
}
