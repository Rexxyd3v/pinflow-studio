import type {Layout,Point} from '../circuit/bench.ts';

// Early projects only have a flag and the four original servo IDs.
export const armKeys=['servo','servo2','servo3','servo4'];
export const pedestal:Point={x:47,z:-38};
export const armOrigin=(layout:Layout)=>layout.parts.armBase??pedestal;
export function mountedServos(layout:Layout){
  if(!layout.parts.armBase)return armKeys;
  const ids:string[]=[];
  for(const [key,p] of Object.entries(layout.parts)){
    if(p.armJoint!==undefined)ids[p.armJoint]=key;
  }
  return ids;
}
export function jointIndex(layout:Layout,key:string){
  if(!layout.arm)return -1;
  return layout.parts.armBase?layout.parts[key]?.armJoint??-1:armKeys.indexOf(key);
}
export function armConnector(index:number){
  return {x:15.67-17.78*index,z:90};
}
