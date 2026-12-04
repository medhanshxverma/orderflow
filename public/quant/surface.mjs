// Synthetic nodes only. Null values represent deliberately withheld observations.
export const tenors=[.08,.16,.25,.5,.75,1];
export const moneyness=[.75,.85,.95,1,1.05,1.15,1.25];
export function surfaceData(vol,skew,mask='Complete grid'){
  if(!Number.isFinite(vol)||vol<0||vol>5||!Number.isFinite(skew)||Math.abs(skew)>.5)throw Error('Invalid surface parameters');
  if(!['Complete grid','Missing central quote','Missing long-dated wing'].includes(mask))throw Error('Invalid missing-node scenario');
  const nodes=tenors.map((t,j)=>moneyness.map((k,i)=>{
    if(mask==='Missing central quote'&&t===.5&&k===1 || mask==='Missing long-dated wing'&&t>=.75&&k>=1.15)return null;
    return Math.max(.001,vol+.12*Math.log(k)**2+skew*Math.log(k)+.018*Math.sqrt(t));
  }));
  const faces=[];
  for(let j=0;j<tenors.length-1;j++)for(let i=0;i<moneyness.length-1;i++){
    const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
    if(corners.every(([x,y])=>nodes[y][x]!==null))faces.push({i,j,corners});
  }
  return {nodes,faces};
}
