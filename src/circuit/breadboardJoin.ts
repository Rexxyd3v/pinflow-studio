import {
  breadboardSeats,isBreadboard,kindOf,matchingEdge,nextId,place,
  type Layout,type Point
} from './bench.ts';
import {selectionSet,transformSelection} from './selection.ts';
import {plugConflict} from './flatWires.ts';

// Commit only links across the new seam. Other nearby boards may have
// deliberately been unclipped without being moved yet.
function clip(next:Layout,moving:Set<string>){
  let joined=false;
  for(const id of moving){
    if(!isBreadboard(id))continue;
    for(const [other,q] of Object.entries(next.parts)){
      const p=next.parts[id];
      if(moving.has(other)||!matchingEdge(id,p,other,q))continue;
      next.parts[id]={...p,clips:[...p.clips??[],other]};
      next.parts[other]={...q,clips:[...q.clips??[],id]};
      joined=true;
    }
  }
  return joined?next:undefined;
}

export function extendBreadboard(layout:Layout,key:string){
  const base=layout.parts[key];
  if(!isBreadboard(key)||!base||base.hidden||base.support)return;
  const id=nextId(layout,kindOf(key));
  for(const at of breadboardSeats(key,base)){
    const next=place(layout,id,at,base.turn??0);
    if(!next||next.parts[id].deck!==base.deck||plugConflict(next,layout))continue;
    const joined=clip(next,new Set([id]));
    if(joined)return {layout:joined,key:id};
  }
}

// Snap by board centre, not pointer position. A populated board or a run of
// boards moves in one rigid transform, including jumpers with manual bends.
export function snapBreadboard(layout:Layout,key:string,point:Point,chosen:string[]=[]){
  if(!isBreadboard(key))return;
  const old=layout.parts[key];
  const adding=!old||old.hidden;
  const moving=adding?new Set([key]):selectionSet(layout,[key,...chosen]);
  const candidates:{distance:number;dx:number;dz:number;turn:number}[]=[];
  for(const id of moving){
    if(kindOf(id)!==kindOf(key))continue;
    const p=layout.parts[id];
    const x=point.x+(adding?0:p.x-old.x),z=point.z+(adding?0:p.z-old.z);
    for(const [other,base] of Object.entries(layout.parts)){
      if(moving.has(other)||base.hidden||base.support||kindOf(other)!==kindOf(id))continue;
      const turn=adding?base.turn??0:p.turn??0;
      if(turn%2!==(base.turn??0)%2)continue;
      for(const seat of breadboardSeats(other,base)){
        const dx=seat.x-x,dz=seat.z-z;
        const distance=Math.hypot(dx,dz);
        if(distance<=7)candidates.push({distance,dx,dz,turn});
      }
    }
  }
  for(const {dx,dz,turn} of candidates.sort((a,b)=>a.distance-b.distance)){
    const at={x:point.x+dx,z:point.z+dz};
    const next=moving.size>1?transformSelection(layout,moving,at.x-old.x,at.z-old.z):place(layout,key,at,turn);
    if(!next||plugConflict(next,layout))continue;
    const joined=clip(next,moving);
    if(joined)return joined;
  }
}
