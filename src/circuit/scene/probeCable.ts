import * as T from 'three';
import {maxProbeBends,probeParts,type ProbeKind,type SensorOptions} from '../../electronics/sensors.ts';

export const probeHead='Probe head';
export const leadPair='Probe leads';
type XZ={x:number;z:number};

// Work in local millimetres so turns, copies and whole-kit moves keep the route.
export function probePaths(kind:ProbeKind,p:SensorOptions){
  const {x,z,bx,bz,auto,boxes}=probeParts(kind,p);
  const bends=p.probeBends??[auto];
  const knots=[new T.Vector3(x,3.79,z-11.71),new T.Vector3(x,3.79,z-16.3)];
  const indices:number[]=[];
  const first=bends[0],last=bends[bends.length-1];
  const shoulder=(sx:number,sz:number,bend:XZ)=>{
    const height=sz-16.3-bend.z;
    if(height>6&&Math.abs(bend.x-sx)>5)
      knots.push(new T.Vector3(sx+.18*(bend.x-sx),3.1,bend.z+.27*height));
  };
  shoulder(x,z,first);
  for(const bend of bends){
    indices.push(knots.length);
    knots.push(new T.Vector3(bend.x,2.55,bend.z));
  }
  shoulder(bx,bz,last);
  knots.push(new T.Vector3(bx,3.79,bz-16.3),new T.Vector3(bx,3.79,bz-11.71));
  const center=new T.CatmullRomCurve3(knots);
  const segments=12*(knots.length-1);
  const paths:[T.Vector3[],T.Vector3[]]=[[],[]];
  // Both strands use one centreline. Offset along its normal so the pair
  // stays together through turns and lands on the correct two header pins.
  for(let i=0;i<=segments;i++){
    const t=i/segments,pt=center.getPoint(t),dir=center.getTangent(t);
    const normal=new T.Vector3(-dir.z,0,dir.x).normalize();
    const end=Math.min(i,segments-i);
    if(end<10){
      const tip=new T.Vector3(i<10?1:-1,0,0);
      normal.lerp(tip,1-T.MathUtils.smoothstep(end,1,10)).normalize();
    }
    if(end>=12){
      for(const [j,[left,right,back,front]] of boxes.entries()){
        const distance=Math.hypot(Math.max(0,left-pt.x,pt.x-right),Math.max(0,back-pt.z,pt.z-front));
        const clearance=j===0?9.7:j===2?4.4:6.7;
        const ramp=1-T.MathUtils.smoothstep(distance,2,11);
        pt.y=Math.max(pt.y,2.55+(clearance-2.55)*ramp*T.MathUtils.smoothstep(end,12,19));
      }
    }
    paths[0].push(pt.clone().addScaledVector(normal,-1.27));
    paths[1].push(pt.clone().addScaledVector(normal,1.27));
  }
  return {paths,indices:indices.map(i=>i*12)};
}

function cableGeometry(kind:ProbeKind,p:SensorOptions){
  const {paths,indices}=probePaths(kind,p);
  return paths.map(points=>{
    const curve=new T.CatmullRomCurve3(points);
    const geo=new T.TubeGeometry(curve,points.length-1,.72,10,false);
    geo.userData.bendIndices=indices;
    return geo;
  });
}

// Recover the part of the curve under the cursor, including routes that fold
// back on themselves. A second drag near an existing bend edits that bend.
export function cableHandle(mesh:T.Mesh<T.TubeGeometry>,hit:T.Vector3,p:SensorOptions,zoom:number){
  const path=mesh.geometry.parameters.path as T.CatmullRomCurve3;
  const indices:number[]=mesh.geometry.userData.bendIndices;
  const local=mesh.worldToLocal(hit.clone());
  let nearest=0,best=Infinity;
  path.points.forEach((pt,i)=>{
    const distance=local.distanceToSquared(pt);
    if(distance<best){best=distance;nearest=i;}
  });
  if(!p.probeBends)return {slot:0,replace:false};
  const closest=indices.reduce((a,b)=>Math.abs(a-nearest)<Math.abs(b-nearest)?a:b);
  const replace=local.distanceTo(path.points[closest])<=Math.max(5,10/zoom)||indices.length>=maxProbeBends;
  return {slot:replace?indices.indexOf(closest):indices.filter(i=>i<nearest).length,replace};
}

// Three clones groups with shared geometry. Only dispose geometry we created
// for this instance, never a sibling's live lead.
const routes=new WeakMap<T.Object3D,string>();
export function poseProbe(model:T.Object3D,kind:ProbeKind,p:SensorOptions){
  const pair=model.getObjectByName(leadPair)!;
  const key=JSON.stringify([p.probeOffset,p.probeBends]);
  const old=routes.get(pair);
  if(key===old)return;
  const {x=0,z=0}=p.probeOffset??{};
  model.getObjectByName(probeHead)!.position.set(x,0,z);
  const next=cableGeometry(kind,p);
  pair.children.forEach((child,i)=>{
    const mesh=child as T.Mesh;
    if(old!==undefined)mesh.geometry.dispose();
    mesh.geometry=next[i];
  });
  routes.set(pair,key);
}
