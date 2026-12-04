// Read-only local observation format. Sequence gaps invalidate a book until a fresh snapshot arrives.
export function inspectFeed(text,now=Date.now()){
  if(typeof text!=='string'||text.length>1048576)throw Error('Limit the local recording to 1 MiB')
  const lines=text.trim().split(/\r?\n/)
  if(!lines[0]||lines.length>4096)throw Error('Use 1–4,096 NDJSON frames')
  const states=new Map()
  let gaps=0,duplicates=0,clockRegressions=0,ignored=0,snapshots=0,updates=0
  function levels(rows,descending){
    if(!Array.isArray(rows)||rows.length>64)throw Error('Expected at most 64 levels per side')
    const map=new Map()
    for(const pair of rows){
      if(!Array.isArray(pair)||pair.length!==2)throw Error('Expected [integer price, quantity]')
      const [p,q]=pair
      if(!Number.isSafeInteger(p)||p<=0||!Number.isSafeInteger(q)||q<=0||map.has(p))throw Error('Invalid level')
      map.set(p,q)
    }
    const keys=[...map.keys()]
    if(keys.some((k,i)=>i>0&&(descending?k>=keys[i-1]:k<=keys[i-1])))throw Error('Unsorted snapshot')
    return map
  }
  for(const line of lines){
    const f=JSON.parse(line)
    if(f.version!==1||f.mode!=='observed'||typeof f.instrument!=='string'||!/^[A-Z0-9.-]{1,16}$/.test(f.instrument)||
       !Number.isSafeInteger(f.sequence)||f.sequence<1||!Number.isSafeInteger(f.utcMs)||f.utcMs<0||f.utcMs>now+60000||
       !['snapshot','level'].includes(f.type))throw Error('Invalid observed frame, clock or instrument')
    let s=states.get(f.instrument)
    if(!s){
      if(states.size>=16)throw Error('Limit the recording to 16 instruments')
      s={sequence:0,utcMs:null,valid:false,bids:new Map(),asks:new Map()};states.set(f.instrument,s)
    }
    if(f.sequence<=s.sequence){duplicates++;continue}
    if(s.sequence&&f.sequence!==s.sequence+1){gaps++;s.valid=false}
    if(s.utcMs!==null&&f.utcMs<s.utcMs){clockRegressions++;s.valid=false}
    s.sequence=f.sequence;s.utcMs=f.utcMs
    if(f.type==='snapshot'){s.bids=levels(f.bids,true);s.asks=levels(f.asks,false);s.valid=true;snapshots++}
    else{
      if(!['bid','ask'].includes(f.side)||!Number.isSafeInteger(f.price)||f.price<=0||!Number.isSafeInteger(f.quantity)||f.quantity<0)throw Error('Invalid incremental level')
      if(!s.valid){ignored++;continue}
      const book=f.side==='bid'?s.bids:s.asks
      if(f.quantity)book.set(f.price,f.quantity);else book.delete(f.price)
      if(book.size>64)throw Error('Depth exceeds the 64-level limit')
      updates++
    }
    if(s.bids.size&&s.asks.size&&Math.max(...s.bids.keys())>=Math.min(...s.asks.keys()))throw Error('Locked or crossed book in this single-venue format')
  }
  return {frames:lines.length,gaps,duplicates,clockRegressions,ignored,snapshots,updates,
    instruments:[...states].map(([symbol,s])=>({symbol,sequence:s.sequence,ageMs:Math.max(0,now-s.utcMs),valid:s.valid,levels:s.bids.size+s.asks.size}))}
}
