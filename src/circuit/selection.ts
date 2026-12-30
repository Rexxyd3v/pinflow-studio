import {onHeaders} from './headerSeats.ts';
import {insideMat,matPoint} from './mat.ts';
import {place,isChassis,placementExtent as extent} from './bench.ts';
import {soilLinksFit,placedBounds,contactBoxes,contactsOverlap,getSockets,byId,kindOf,nextId,pin,worldPoint,deckAt,deckTop,lift,fitsDeck,removePart,type Layout,type Point} from './bench.ts';

export function selectionSet(layout:Layout,keys:Iterable<string>){
  const ids=new Set([...keys].filter(k=>layout.parts[k]&&!layout.parts[k].hidden));
  let changed=true;
  while(changed){
    changed=false;
    for(const [key,p] of Object.entries(layout.parts)){
      if(p.hidden||ids.has(key))continue;
      if((p.armJoint!==undefined&&ids.has('armBase'))||p.clips?.some(id=>ids.has(id))||(p.support&&ids.has(p.support))||(p.host&&ids.has(p.host))||(p.reader&&ids.has(p.reader))||(p.deck&&ids.has(p.deck))||(p.holes&&ids.has(byId.get(p.holes[0])?.part??"")&&(!onHeaders(p)||ids.has(byId.get(p.holes.at(-1)!)?.part??"")))||
        [...ids].some(id=>layout.parts[id].group&&layout.parts[id].group===p.group||
          layout.parts[id].wheel===key||layout.parts[id].rearWheel===key)){
        ids.add(key);changed=true;
      }
    }
  }
  return ids;
}

// A motion selection includes passengers. Removing their carrier should
// detach them, unless the user explicitly deletes the entire assembly.
export function removeSelection(layout:Layout,keys:Iterable<string>,assembly=false){
  getSockets(layout);
  const ids=selectionSet(layout,keys);
  const targets=[...ids].filter(id=>{
    if(assembly)return true;
    const p=layout.parts[id];
    return !(p.deck&&ids.has(p.deck)||p.reader&&ids.has(p.reader)||p.support&&ids.has(p.support));
  });
  let next=layout;
  for(const id of targets){
    if(next.parts[id]&&!next.parts[id].hidden)next=removePart(next,id);
  }
  return next;
}
// Move just the empty chassis or the inserted card to a clear spot.
// Do not disturb the circuit if there is no room on this mat.
export function detachCarrier(layout:Layout,key:string){
  const chassis=isChassis(key);
  const id=chassis?key:Object.keys(layout.parts).find(k=>layout.parts[k].reader===key);
  if(!id)return;
  const p=layout.parts[id];
  const base=chassis?removePart(layout,key):layout;
  const [w,d]=placedBounds(id,p);
  for(let n=1;n<=12;n++)for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
    const at={x:p.x+x*((chassis?2:1)*w+n*12),z:p.z+z*((chassis?2:1)*d+n*12)};
    if(!insideMat(layout.matSize,at,w,d))continue;
    const next=place(base,id,at,p.turn,true);
    if(!next||next.parts[id].reader||next.parts[id].deck)continue;
    next.parts[id]={...next.parts[id]};
    delete next.parts[id].group;
    return next;
  }
}
export function dragDelta(layout:Layout,ids:Iterable<string>,dx:number,dz:number){
  if(!layout.matSize||layout.matSize==='full')return {dx,dz};
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const id of ids){
    const {x,z,w,d}=extent(id,layout.parts[id]);
    left=Math.min(left,x-w);right=Math.max(right,x+w);
    top=Math.min(top,z-d);bottom=Math.max(bottom,z+d);
  }
  const x=(left+right)/2,z=(top+bottom)/2;
  const center=matPoint(layout.matSize,{x:x+dx,z:z+dz},(right-left)/2,(bottom-top)/2);
  return {dx:center.x-x,dz:center.z-z};
}
export function transformSelection(layout:Layout,keys:Iterable<string>,dx:number,dz:number,quarter=0):Layout|undefined {
  const ids=selectionSet(layout,keys);
  if(!ids.size)return;
  getSockets(layout);
  if([...ids].some(k=>layout.parts[k].holes?.some(h=>!ids.has(byId.get(h)!.part))))return;
  if(Object.entries(layout.parts).some(([key,p])=>onHeaders(p)&&!ids.has(key)&&
    p.holes!.some(h=>ids.has(byId.get(h)!.part))))return;
  if([...ids].some(k=>layout.parts[k].host&&!ids.has(layout.parts[k].host!)))return;
  if([...ids].some(k=>layout.parts[k].reader&&!ids.has(layout.parts[k].reader!)))return;
  const rows=[...ids].map(k=>layout.parts[k]);
  const pivot=ids.has('armBase')&&ids.size===5?layout.parts.armBase:undefined;
  const cx=pivot?.x??rows.reduce((s,p)=>s+p.x,0)/rows.length,cz=pivot?.z??rows.reduce((s,p)=>s+p.z,0)/rows.length;
  const move=(p:Pick<Point,'x'|'z'>)=>worldPoint({x:cx+dx,z:cz+dz,turn:quarter},{x:p.x-cx,z:p.z-cz});
  const parts={...layout.parts};
  const leaving=new Set<string>();
  const detached=new Set<string>();
  // Moving only the wheels releases the axles, just like a single-wheel drag.
  // Stage the change here so a blocked move leaves both motors untouched.
  for(const [motor,p] of Object.entries(layout.parts)){
    if(ids.has(motor)||p.hidden)continue;
    for(const slot of ['wheel','rearWheel'] as const){
      const wheel=p[slot];
      if(!wheel||!ids.has(wheel)||(!dx&&!dz&&!quarter))continue;
      parts[motor]={...parts[motor]};
      delete parts[motor][slot];
      detached.add(wheel);
    }
  }
  for(const id of ids){
    const p=parts[id];parts[id]={...p,...move(p),turn:((p.turn??0)+quarter+4)%4};
    if(detached.has(id))delete parts[id].deck;
    const a=extent(id,parts[id]);
    if(!insideMat(layout.matSize,a,a.w,a.d))return;
    if(p.support&&!ids.has(p.support))return;
    if(!p.deck||ids.has(p.deck)||p.holes||p.host||p.reader||p.support||kindOf(id)==='wheel')continue;
    const supported=lift(id,p)===deckTop
      ?fitsDeck(layout,p.deck,id,parts[id])
      :deckAt(layout,parts[id])===p.deck;
    if(!supported)leaving.add(p.deck);
  }
  // A rigid selection leaves its support as one unit, including mounted
  // leads, cards and wheels. Check the old chassis as an obstacle again.
  for(const id of ids){
    const p=parts[id];
    if(p.deck&&leaving.has(p.deck))delete p.deck;
    if(p.holes)continue;
    const boxes=contactBoxes(id,parts[id]);
    for(const [other,q] of Object.entries(layout.parts)){
      if(ids.has(other)||q.hidden||q.holes&&!onHeaders(q)||q.deck===id||other===p.deck)continue;
      if(p.deck&&p.deck===q.deck&&(lift(id,p)<deckTop)!==(lift(other,q)<deckTop))continue;
      if(contactsOverlap(boxes,contactBoxes(other,q)))return;
    }
  }
  if(!soilLinksFit(parts))return;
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
  if(ids.has('armBase')||[...ids].some(k=>layout.parts[k].armJoint!==undefined))return;
  // Preserve a complete breadboard assembly, while loose copies of a selected
  // leaded part are detached from the original board.
  const next={...layout,parts:{...layout.parts},wires:[...layout.wires]};
  const names=new Map<string,string>();
  const groups=new Map<string,string>();
  let g=1;const used=new Set(Object.values(layout.parts).map(p=>p.group));
  for(const id of ids){
    const p=layout.parts[id],key=nextId(next,kindOf(id));names.set(id,key);
    // nextId can reuse a deleted base slot. Mark it occupied immediately
    // so the next selected part of this kind gets a distinct socket prefix.
    next.parts[key]={...p,hidden:false};
  }
  const remap=(id:string)=>{const s=byId.get(id)!;return pin(names.get(s.part)!,unpin(s.part,id));};
  function unpin(key:string,id:string){
    const base=kindOf(key);
    return getSockets({parts:{[base]:{x:0,z:0}},wires:[]}).find(s=>pin(key,s.id)===id)!.id;
  }
  for(const [id,key] of names){
    const p={...layout.parts[id]};
    if(p.clips)p.clips=p.clips.map(k=>names.get(k)!);
    if(p.group){
      if(!groups.has(p.group)){while(used.has('group'+g))g++;groups.set(p.group,'group'+g);used.add('group'+g);}
      p.group=groups.get(p.group);
    }
    if(p.support){p.support=names.get(p.support);if(!p.support)delete p.rise;}
    if(p.pumpId)p.pumpId=names.get(p.pumpId);
    if(p.outletId)p.outletId=names.get(p.outletId);
    if(p.soilSeat){
      const pot=names.get(p.soilSeat.pot);
      if(pot)p.soilSeat={...p.soilSeat,pot};
      else delete p.soilSeat;
    }
    if(p.cardId)p.cardId=crypto.randomUUID();
    if(p.pickup){
      const board=names.get(p.pickup.board);
      if(board)p.pickup={...p.pickup,board};else delete p.pickup;
    }
    if(p.usbDrive)p.usbDrive=crypto.randomUUID();
    if(p.host){p.host=names.get(p.host);if(!p.host)delete p.host;}
    if(p.reader){p.reader=names.get(p.reader);if(!p.reader){delete p.reader;delete p.rise;}}
    if(p.deck){p.deck=names.get(p.deck);if(!p.deck)delete p.deck;}
    for(const slot of ['wheel','rearWheel'] as const){if(p[slot]){p[slot]=names.get(p[slot]!);if(!p[slot])delete p[slot];}}
    if(p.holes){if(p.holes.every(h=>ids.has(byId.get(h)!.part)))p.holes=p.holes.map(remap);else {delete p.holes;delete p.rise;}}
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

