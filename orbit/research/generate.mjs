import fs from 'node:fs/promises'
import {matcher} from '../../public/engine-api.js'
import {runResearch} from '../../public/orbit/research-run.mjs'
import {SEEDS} from '../../public/orbit/research-metrics.mjs'
const bytes=await fs.readFile(new URL('../../public/assets/matcher.wasm',import.meta.url))
const run=request=>runResearch(request,()=>matcher(bytes))
const requests={matrix:{kind:'matrix'},parallel:{kind:'parallel',checkpoint:0,intervention:'liquidity'},
  arena:{kind:'arena',liquidity:16},arenaThin:{kind:'arena',liquidity:4},realism:{kind:'realism'},workbench:{kind:'workbench',seeds:[SEEDS[0]]}}
const single=process.argv[2]
if(single&&!Object.hasOwn(requests,single))throw Error('Choose '+Object.keys(requests).join(', '))
for(const [name,request] of Object.entries(requests)){
  if(single&&name!==single)continue
  const result=await run(request)
  await fs.writeFile(new URL('../../public/data/orbit-research-'+name+'.json',import.meta.url),JSON.stringify(result)+'\n')
  console.log(name,result.rows.length)
}
