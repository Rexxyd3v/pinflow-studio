export type ResistorLink={a:string;b:string;ohms:number};
// Insert a virtual 1 A test source into an isolated passive network.
// Solve only the island containing the red lead, with COM as the reference.
export function resistance(links:ResistorLink[],a:string,b:string):number|null{
  if(a===b)return 0;
  const nodes=new Set([a]);
  for(const id of nodes)for(const e of links){
    if(e.a===id)nodes.add(e.b);
    if(e.b===id)nodes.add(e.a);
  }
  if(!nodes.has(b))return Infinity;
  nodes.delete(b);
  if(nodes.size>256)return null;
  const indices=new Map([...nodes].map((v,i)=>[v,i]));
  const n=nodes.size,m=Array.from(nodes,()=>new Float64Array(n+1));
  for(const e of links){
    const i=indices.get(e.a),j=indices.get(e.b);
    const g=1/e.ohms;
    if(i!==undefined)m[i][i]+=g;
    if(j!==undefined)m[j][j]+=g;
    if(i!==undefined&&j!==undefined){m[i][j]-=g;m[j][i]-=g;}
  }
  m[0][n]=1;
  for(let k=n-1;k>0;k--){
    if(m[k][k]<=0)return null;
    for(let i=0;i<k;i++)if(m[i][k]){
      const factor=m[i][k]/m[k][k];
      for(let j=0;j<k;j++)m[i][j]-=factor*m[k][j];
    }
  }
  return m[0][0]>0?1/m[0][0]:null;
}
export type PointSample={ms:number;a:number|null;b:number|null};
export function waveform(samples:PointSample[],ch:'a'|'b',span:number){
  const end=samples.at(-1)?.ms??0,start=end-span;
  let min=Infinity,max=-Infinity;
  for(const s of samples){
    const v=s[ch];
    if(v===null||s.ms<start)continue;
    min=Math.min(min,v);max=Math.max(max,v);
  }
  const mid=(min+max)/2;
  let rise:number|undefined,fall:number|undefined,high:boolean|undefined;
  let hz:number|undefined,duty:number|undefined;
  for(const s of samples){
    const v=s[ch];
    if(s.ms<start)continue;
    if(v===null){high=undefined;rise=fall=hz=duty=undefined;continue;}
    if(max-min<.05)continue;
    const next=v>=mid;
    if(high===false&&next){
      if(rise!==undefined&&fall!==undefined&&s.ms>rise){
        hz=1000/(s.ms-rise);duty=(fall-rise)/(s.ms-rise);
      }
      rise=s.ms;fall=undefined;
    }
    if(high===true&&!next)fall=s.ms;
    high=next;
  }
  return {min,max,hz,duty,pp:min===Infinity?null:max-min};
}
