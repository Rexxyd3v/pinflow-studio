import {Vector3, type Object3D, type Ray} from 'three';

const travel=280*Math.PI/180;
export const dialRotation=(percent:number)=>(.5-percent/100)*travel;

// The cross is an actual hole in the GLB. Pick the entire circular face,
// including the recessed slot and rim, in the carrier's working plane.
export function screwHit(screw:Object3D,ray:Ray,zoom:number) {
  if(ray.direction.y>=-1e-5)return;
  const center=screw.localToWorld(new Vector3(0,.23,0));
  const distance=(center.y-ray.origin.y)/ray.direction.y;
  if(distance<0)return;
  const point=ray.at(distance,new Vector3());
  const radius=point.distanceTo(center);
  if(radius>Math.min(2.3,Math.max(1.72,7/zoom)))return;
  // The centre has no reliable angle. Keep linear dragging there and at low zoom.
  const angle=radius*zoom>=4&&radius>=.6?Math.atan2(point.z-center.z,point.x-center.x):undefined;
  return {center,angle};
}

export type ScrewDrag={center:Vector3;angle:number|undefined;value:number};
export function turnScrew(drag:ScrewDrag,point:Vector3) {
  const dx=point.x-drag.center.x,dz=point.z-drag.center.z;
  if(Math.hypot(dx,dz)<.4){
    drag.angle=undefined;
    return drag.value;
  }
  const angle=Math.atan2(dz,dx);
  if(drag.angle!==undefined){
    const delta=angle-drag.angle;
    // Unwrap the angle at ±π and stop at either end of the potentiometer.
    drag.value=Math.max(0,Math.min(100,drag.value+Math.atan2(Math.sin(delta),Math.cos(delta))*100/travel));
  }
  drag.angle=angle;
  return drag.value;
}
