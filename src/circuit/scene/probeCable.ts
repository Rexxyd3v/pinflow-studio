import * as T from 'three';
import {maxProbeBends,probeParts,type ProbeKind,type SensorOptions} from '../../electronics/sensors.ts';
import {contactBoxes,lift,localPoint,topOf,type Layout} from '../bench.ts';

export const probeHead='Probe head';
export const leadPair='Probe leads';
type XZ={x:number;z:number};
type Obstacle=XZ&{w:number;d:number;top:number};

// Convert surrounding solids to the kit's local plane, including when the
// kit is rotated or raised on a support. Both leads must clear each solid.
export function probeObstacles(layout:Layout,key:string):Obstacle[]{
  const base=layout.parts[key],floor=lift(key,base),turned=(base.turn??0)%2;
  const obstacles:Obstacle[]=[];
  for(const [id,p] of Object.entries(layout.parts)){
    if(id===key||p.hidden||id===base.support||id===base.deck)continue;
    const top=topOf(id,p)-floor;
    if(top<=1.8)continue;
    for(const box of contactBoxes(id,p)){
      const {x,z}=localPoint(base,box);
      obstacles.push({x,z,w:turned?box.d:box.w,d:turned?box.w:box.d,top});
    }
  }
  return obstacles;
}

// Work in local millimetres so turns, copies and whole-kit moves keep the route.
export function probePaths(kind:ProbeKind,p:SensorOptions,obstacles:Obstacle[]=[]){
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
  // Long bends need enough samples to catch even narrow obstacles. Preserve
  // the knot indices used for dragging an existing bend.
  const offsets=[0],times=[0];
  for(let i=1;i<knots.length;i++){
    const count=Math.min(160,Math.max(12,Math.ceil(knots[i].distanceTo(knots[i-1])/1.6)));
    for(let j=1;j<=count;j++)times.push((i-1+j/count)/(knots.length-1));
    offsets.push(times.length-1);
  }
  const segments=times.length-1;
  const paths:[T.Vector3[],T.Vector3[]]=[[],[]];
  // Both strands use one centreline. Offset along its normal so the pair
  // stays together through turns and lands on the correct two header pins.
  for(let i=0;i<=segments;i++){
    const t=times[i],pt=center.getPoint(t),dir=center.getTangent(t);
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
    for(const box of obstacles){
      const dx=Math.max(0,Math.abs(pt.x-box.x)-box.w);
      const dz=Math.max(0,Math.abs(pt.z-box.z)-box.d);
      // 1.27 mm to either wire centre plus insulation and sampling margin.
      const ramp=1-T.MathUtils.smoothstep(Math.hypot(dx,dz),3.5,13);
      if(ramp>0)pt.y=Math.max(pt.y,2.55+(box.top+1.35-2.55)*ramp*T.MathUtils.smoothstep(end,0,10));
    }
    paths[0].push(pt.clone().addScaledVector(normal,-1.27));
    paths[1].push(pt.clone().addScaledVector(normal,1.27));
  }
  return {paths,indices:indices.map(i=>offsets[i])};
}

function cableGeometry(kind:ProbeKind,p:SensorOptions,obstacles:Obstacle[]){
  const {paths,indices}=probePaths(kind,p,obstacles);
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
export function poseProbe(model:T.Object3D,kind:ProbeKind,p:SensorOptions,obstacles:Obstacle[]=[]){
  const pair=model.getObjectByName(leadPair)!;
  const key=JSON.stringify([p.probeOffset,p.probeBends,obstacles]);
  const old=routes.get(pair);
  if(key===old)return;
  const {x=0,z=0}=p.probeOffset??{};
  model.getObjectByName(probeHead)!.position.set(x,0,z);
  const next=cableGeometry(kind,p,obstacles);
  pair.children.forEach((child,i)=>{
    const mesh=child as T.Mesh;
    if(old!==undefined)mesh.geometry.dispose();
    mesh.geometry=next[i];
  });
  routes.set(pair,key);
}
