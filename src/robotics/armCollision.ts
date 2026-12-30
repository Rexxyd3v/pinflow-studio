import type {Point} from '../circuit/bench.ts';
import {armPose,pedestal} from './robotArm.ts';

type XYZ=[number,number,number];
export type Obstacle={key:string;min:XYZ;max:XYZ};

// Slab test for a link centreline against a box expanded by link thickness.
function intersects(a:XYZ,b:XYZ,r:number,box:Obstacle){
  let first=0,last=1;
  for(let i=0;i<3;i++){
    const delta=b[i]-a[i],lo=box.min[i]-r-a[i],hi=box.max[i]+r-a[i];
    if(Math.abs(delta)<1e-9){if(lo>0||hi<0)return false;continue;}
    first=Math.max(first,(delta>0?lo:hi)/delta);
    last=Math.min(last,(delta>0?hi:lo)/delta);
    if(first>last)return false;
  }
  return true;
}

function contact(angles:number[],boxes:Obstacle[],base:Point){
  const {yaw,bx,by,cx,cy,grip}=armPose(angles);
  const angle=yaw-(base.turn??0)*Math.PI/2;
  const c=Math.cos(angle),s=Math.sin(angle);
  const at=(x:number,y:number,z:number):XYZ=>[base.x+c*x+s*z,y,base.z-s*x+c*z];
  const links:[XYZ,XYZ,number][]=[[at(cx,cy,0),at(cx-33,cy-17,0),15]];
  for(const sign of [-1,1]){
    const z=sign*35;
    links.push([at(0,66,z),at(bx,by,z),8]);
    for(const h of [0,-18])links.push([at(bx,by+h,sign*17),at(cx,cy+h,sign*17),6]);
    const finger=(x:number,d:number)=>at(cx-33+x*Math.cos(grip)+d*Math.sin(grip),
      cy-28.6,sign*(10+d*Math.cos(grip)-x*Math.sin(grip)));
    links.push([finger(0,6),finger(-26,10),5],[finger(-26,10),finger(-50,10),5]);
  }
  for(const box of boxes)for(const [a,b,r] of links){
    if(Math.max(a[1],b[1])+r+1<box.min[1]||Math.min(a[1],b[1])-r-1>box.max[1])continue;
    if(intersects(a,b,r+1,box))return box.key;
  }
}

// Advance each joint in substeps. At 250 mm reach a 0.2 degree step
// travels < 0.9 mm, covered by the 1 mm margin even for thin obstacles.
export function sweepArm(from:number[],target:number[],boxes:Obstacle[],base=pedestal){
  const angles=[...from],blocked=new Map<number,string>();
  const travel=target.map((v,i)=>v-from[i]);
  const count=Math.ceil(Math.max(...travel.map(Math.abs))/.2);
  if(!boxes.length||!count)return {angles:target,blocked};
  // A part placed inside an existing pose must be escapable.
  const initial=boxes.filter(b=>contact(from,[b],base));
  let active=boxes.filter(b=>!initial.includes(b));
  for(let step=1;step<=count;step++){
    for(let i=0;i<4;i++){
      if(!travel[i]||blocked.has(i))continue;
      const old=angles[i];
      angles[i]=step===count?target[i]:from[i]+travel[i]*step/count;
      const obstruction=contact(angles,active,base);
      if(obstruction){angles[i]=old;blocked.set(i,obstruction);}
      else if(initial.length){
        for(let j=initial.length-1;j>=0;j--)if(!contact(angles,[initial[j]],base))active.push(...initial.splice(j,1));
      }
    }
  }
  return {angles,blocked};
}
