import fs from 'node:fs/promises'
import {matcher} from '../../public/engine-api.js'
import {runResearch} from '../../public/orbit/research-run.mjs'
const path=process.argv[2]
if(!path)throw Error('Pass an exported Orbit run JSON or a research request JSON')
if((await fs.stat(path)).size>1048576)throw Error('Request file exceeds 1 MiB')
const obj=JSON.parse(await fs.readFile(path,'utf8'))
const request=obj.baseline?{...obj.request,kind:obj.kind,seeds:obj.seeds}:obj
if(request.checkpoint==='workspace')throw Error('Workspace branches require their original active snapshot')
const bytes=await fs.readFile(new URL('../../public/assets/matcher.wasm',import.meta.url))
console.log(JSON.stringify(await runResearch(request,()=>matcher(bytes))))
