import type {Layout} from './bench.ts';

export const pitch=2.54;
const small={width:70,depth:30,columns:24,rows:9};
const medium={width:70,depth:50,columns:24,rows:18};
const large={width:90,depth:70,columns:32,rows:25};
export const perfSpecs={
  perfGreenS:{...small,green:true,prefix:'PGS'},
  perfGreenM:{...medium,green:true,prefix:'PGM'},
  perfGreenL:{...large,green:true,prefix:'PGL'},
  perfBrownS:{...small,green:false,prefix:'PBS'},
  perfBrownM:{...medium,green:false,prefix:'PBM'},
  perfBrownL:{...large,green:false,prefix:'PBL'},
} as const;
export type PerfKind=keyof typeof perfSpecs;
export type PerfSpec=typeof perfSpecs[PerfKind];
export const perfKinds=Object.keys(perfSpecs) as PerfKind[];
export const perfSizes=Object.fromEntries(perfKinds.map(k=>[k,[perfSpecs[k].width/2,perfSpecs[k].depth/2]])) as Record<PerfKind,number[]>;
export function perfKind(key:string){
  const k=key.replace(/\d+$/,'');
  return Object.hasOwn(perfSpecs,k)?k as PerfKind:undefined;
}
export function padName(spec:PerfSpec,i:number){
  return String.fromCharCode(65+Math.floor(i/spec.columns))+(i%spec.columns+1);
}
export function padId(key:string,i:number){
  const kind=perfKind(key)!;
  const spec=perfSpecs[kind];
  return spec.prefix+key.slice(kind.length)+' '+padName(spec,i);
}
export function padAt(spec:PerfSpec,i:number){
  return {x:(i%spec.columns-(spec.columns-1)/2)*pitch,z:(Math.floor(i/spec.columns)-(spec.rows-1)/2)*pitch};
}
export function perfHoles(kind:PerfKind){
  const spec=perfSpecs[kind];
  return Array.from({length:spec.rows*spec.columns},(_,i)=>({
    part:kind,id:padId(kind,i),y:8,...padAt(spec,i)
  }));
}
// Local indices survive rotation, moving the board, and cloning a wired assembly.
// An equal pair tins a single lead. Other pairs join adjacent pads only.
export type Joint=[number,number];
export function validSolder(spec:PerfSpec,joints:Joint[]){
  if(!Array.isArray(joints)||joints.length>spec.rows*spec.columns*3)return false;
  const seen=new Set<number>();
  for(const pair of joints){
    if(!Array.isArray(pair)||pair.length!==2)return false;
    const [a,b]=pair;
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<a||b>=spec.columns*spec.rows)return false;
    if(a!==b&&b-a!==spec.columns&&!(b===a+1&&b%spec.columns!==0))return false;
    const id=a*1024+b;
    if(seen.has(id))return false;
    seen.add(id);
  }
  return true;
}
export function padPath(spec:PerfSpec,a:number,b:number){
  const path=[a];
  const dx=b%spec.columns-a%spec.columns;
  const dz=Math.floor(b/spec.columns)-Math.floor(a/spec.columns);
  function move(n:number,step:number){
    for(let i=0;i<Math.abs(n);i++)path.push(path.at(-1)!+step*Math.sign(n));
  }
  if(Math.abs(dx)>=Math.abs(dz)){move(dx,1);move(dz,spec.columns);}
  else{move(dz,spec.columns);move(dx,1);}
  return path;
}
export function solderStroke(spec:PerfSpec,old:Joint[],path:number[],erase=false){
  if(!path.length)return old;
  const entries=new Map(old.map(j=>[j[0]*1024+j[1],j]));
  if(erase&&path.length===1)return old.filter(j=>!j.includes(path[0]));
  for(let i=path.length>1?1:0;i<path.length;i++){
    const a=path[i-1]??path[i],b=path[i];
    const joint:Joint=[Math.min(a,b),Math.max(a,b)];
    const id=joint[0]*1024+joint[1];
    if(erase)entries.delete(id);else entries.set(id,joint);
  }
  const next=[...entries.values()];
  if(!validSolder(spec,next))throw Error('Invalid perfboard bridge');
  return next;
}
export function solderLinks(layout:Layout,join:(a:string,b:string)=>void){
  for(const [key,p] of Object.entries(layout.parts)){
    if(!p.solder?.length||p.hidden)continue;
    for(const [a,b] of p.solder)if(a!==b)join(padId(key,a),padId(key,b));
  }
}
