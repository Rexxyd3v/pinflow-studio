import {boundsOf,getSockets,byId,kindOf,nextId,pin,worldPoint,type Layout,type Point} from './bench.ts';

export function selectionSet(layout:Layout,keys:Iterable<string>){
  const ids=new Set([...keys].filter(k=>layout.parts[k]&&!layout.parts[k].hidden));
  let changed=true;
  while(changed){
    changed=false;
    for(const [key,p] of Object.entries(layout.parts)){
      if(p.hidden||ids.has(key))continue;
      if((p.reader&&ids.has(p.reader))||(p.deck&&ids.has(p.deck))||(p.holes&&ids.has(byId.get(p.holes[0])?.part??""))||
        [...ids].some(id=>layout.parts[id].group&&layout.parts[id].group===p.group||
          layout.parts[id].wheel===key||layout.parts[id].rearWheel===key)){
        ids.add(key);changed=true;
      }
    }
  }
  return ids;
}
function extent(key:string,p:Point){
  return {...p,w:boundsOf(key,p.turn)[0],d:boundsOf(key,p.turn)[1]};
}
export function transformSelection(layout:Layout,keys:Iterable<string>,dx:number,dz:number,quarter=0):Layout|undefined {
  const ids=selectionSet(layout,keys);
  if(!ids.size)return;
  getSockets(layout);
  if([...ids].some(k=>layout.parts[k].holes&&!ids.has(byId.get(layout.parts[k].holes![0])!.part)))return;
  if([...ids].some(k=>layout.parts[k].reader&&!ids.has(layout.parts[k].reader!)))return;
  const rows=[...ids].map(k=>layout.parts[k]);
  const cx=rows.reduce((s,p)=>s+p.x,0)/rows.length,cz=rows.reduce((s,p)=>s+p.z,0)/rows.length;
  const move=(p:Pick<Point,'x'|'z'>)=>worldPoint({x:cx+dx,z:cz+dz,turn:quarter},{x:p.x-cx,z:p.z-cz});
  const parts={...layout.parts};
  for(const id of ids){
    const p=parts[id];parts[id]={...p,...move(p),turn:((p.turn??0)+quarter+4)%4};
    const a=extent(id,parts[id]);
    if(Math.abs(a.x)+a.w>240||Math.abs(a.z)+a.d>165)return;
    if(p.deck&&ids.has(p.deck)||p.holes||kindOf(id)==='wheel')continue;
    for(const [other,q] of Object.entries(layout.parts)){
      if(ids.has(other)||q.hidden||q.holes||q.deck===id||other===p.deck)continue;
      const b=extent(other,q);
      if(Math.abs(a.x-b.x)<a.w+b.w+1&&Math.abs(a.z-b.z)<a.d+b.d+1)return;
    }
  }
  return {...layout,parts,wires:layout.wires.map(w=>w.bends&&ids.has(byId.get(w.a)!.part)&&ids.has(byId.get(w.b)!.part)?
    {...w,bends:w.bends.map(move)}:w)};
}
export function groupSelection(layout:Layout,keys:Iterable<string>,ungroup=false):Layout{
  const ids=selectionSet(layout,keys);
  const parts={...layout.parts};
  const used=new Set(Object.values(parts).map(p=>p.group));
  let n=1;while(used.has('group'+n))n++;
  for(const k of ids){parts[k]={...parts[k]};delete parts[k].group;if(!ungroup)parts[k].group='group'+n;}
  return {...layout,parts};
}
export function duplicateSelection(layout:Layout,keys:Iterable<string>){
  const ids=selectionSet(layout,keys);
  getSockets(layout);
  // Preserve a complete breadboard assembly, while loose copies of a selected
  // leaded part are detached from the original board.
  const next={...layout,parts:{...layout.parts},wires:[...layout.wires]};
  const names=new Map<string,string>();
  const groups=new Map<string,string>();
  let g=1;const used=new Set(Object.values(layout.parts).map(p=>p.group));
  for(const id of ids){
    const p=layout.parts[id],key=nextId(next,kindOf(id));names.set(id,key);
    next.parts[key]={...p,hidden:true};
  }
  const remap=(id:string)=>{const s=byId.get(id)!;return pin(names.get(s.part)!,unpin(s.part,id));};
  function unpin(key:string,id:string){
    const base=kindOf(key);
    return getSockets({parts:{[base]:{x:0,z:0}},wires:[]}).find(s=>pin(key,s.id)===id)!.id;
  }
  for(const [id,key] of names){
    const p={...layout.parts[id]};
    if(p.group){
      if(!groups.has(p.group)){while(used.has('group'+g))g++;groups.set(p.group,'group'+g);used.add('group'+g);}
      p.group=groups.get(p.group);
    }
    if(p.cardId)p.cardId=crypto.randomUUID();
    if(p.reader){p.reader=names.get(p.reader);if(!p.reader)delete p.reader;}
    if(p.deck){p.deck=names.get(p.deck);if(!p.deck)delete p.deck;}
    for(const slot of ['wheel','rearWheel'] as const){if(p[slot]){p[slot]=names.get(p[slot]!);if(!p[slot])delete p[slot];}}
    if(p.holes){if(ids.has(byId.get(p.holes[0])!.part))p.holes=p.holes.map(remap);else delete p.holes;}
    next.parts[key]=p;
  }
  next.wires.push(...layout.wires.filter(w=>ids.has(byId.get(w.a)!.part)&&ids.has(byId.get(w.b)!.part))
    .map(w=>({...w,a:remap(w.a),b:remap(w.b),bends:w.bends?.map(p=>({...p}))})));
  getSockets(next);
  for(let radius=12;radius<=360;radius+=12){
    for(const [dx,dz] of [[radius,0],[0,radius],[-radius,0],[0,-radius],[radius,radius],[-radius,-radius]]){
      const moved=transformSelection(next,names.values(),dx,dz);
      if(moved)return {layout:moved,keys:[...names.values()]};
    }
  }
  return undefined;
}

