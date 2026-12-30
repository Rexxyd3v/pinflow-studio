import type {Point} from './bench.ts';
import {pitch,stripX} from './pinStrip.ts';
import {headerBoards,type HeaderKind} from '../boards/esp/espPins.ts';

export type FemaleRow={key:string,base:Point,ids:string[]};
export const onHeaders=(p:Point)=>!!p.holes?.[0]?.startsWith('HDR-F');
const axes=[[1,0],[0,1],[-1,0],[0,-1]];

// Use the same left-then-right pin order as the physical board. A long row
// can take any contiguous run, including a row installed back to front.
export function headerSeats(rows:FemaleRow[],kind:HeaderKind,at:Point,turn:number,assist:boolean){
  const spec=headerBoards[kind],n=spec.left.length,span=spec.span*pitch;
  const seats:{left:FemaleRow,right:FemaleRow,pose:Point,d:number}[]=[];
  for(const left of rows){
    const a=left.base,u=a.turn??0;
    const t=(turn+(turn%2===u%2?1:0))%4;
    const [sx,sz]=axes[t],[ax,az]=axes[(t+1)%4];
    const [ux,uz]=axes[u];
    const baseX=a.x+sx*span/2,baseZ=a.z+sz*span/2;
    const across=(at.x-baseX)*sx+(at.z-baseZ)*sz;
    if(Math.abs(across)>(assist?span/2+2:1.3))continue;
    for(const right of rows){
      const b=right.base,v=b.turn??0;
      if(left===right||v%2!==u%2||a.deck!==b.deck||a.support!==b.support||
        !!a.holes!==!!b.holes||a.rise!==b.rise)continue;
      const dx=a.x+sx*span-b.x,dz=a.z+sz*span-b.z;
      if(Math.abs(dx*sx+dz*sz)>.01)continue;
      const [vx,vz]=axes[v];
      for(let i=0;i<=left.ids.length-n;i++){
        const center=stripX(i+(n-1)/2,left.ids.length);
        const x=baseX+ux*center,z=baseZ+uz*center;
        const along=(at.x-x)*ax+(at.z-z)*az;
        if(Math.abs(along)>(assist?6:1.3))continue;
        const offset=(dx+ux*center)*vx+(dz+uz*center)*vz;
        const start=offset/pitch+(right.ids.length-n)/2,j=Math.round(start);
        if(j<0||j+n>right.ids.length||Math.abs(start-j)*pitch>.01)continue;
        const l=left.ids.slice(i,i+n),r=right.ids.slice(j,j+n);
        if(ux*ax+uz*az<0)l.reverse();
        if(vx*ax+vz*az<0)r.reverse();
        seats.push({left,right,pose:{x,z,turn:t,holes:l.concat(r)},d:Math.hypot(along,across)});
      }
    }
  }
  return seats.sort((a,b)=>a.d-b.d);
}
