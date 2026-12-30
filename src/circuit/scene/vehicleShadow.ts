import type {DirectionalLight} from 'three';
import type {Layout} from '../bench.ts';
import type {Pose} from '../../robotics/robotMotion.ts';

export function onlyVehicle(layout:Layout,deck:string) {
  return !layout.arm && Object.entries(layout.parts).every(([id,p])=>p.hidden||id===deck||p.deck===deck);
}

// A directional light translated with all its casters sees the same depth
// image. Move its projection every frame, even between wheel-detail updates.
// Return true when a change in silhouette requires a fresh depth pass.
export function syncShadow(light:DirectionalLight,view:{x:number;z:number},
  previous:Pose|undefined,pose:Pose|undefined,isolated:boolean,offset={x:-70,y:180,z:60}) {
  const tracking=isolated&&pose!==undefined;
  const {x,z}=tracking?pose:view;
  const target=light.target.position;
  const moved=Math.hypot(x-target.x,z-target.z);
  if(moved>(tracking?0:55)){
    target.set(x,0,z);
    light.position.set(x+offset.x,offset.y,z+offset.z);
    if(!tracking)return true;
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
  }
  if(!pose||!previous)return pose!==previous;
  // With other parts on the mat their shadows must stay fixed in world space.
  return pose.angle!==previous.angle||(!tracking&&(pose.x!==previous.x||pose.z!==previous.z));
}
