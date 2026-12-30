import * as T from 'three';
import {maxProbeBends,probeParts,type ProbeKind,type SensorOptions} from '../../electronics/sensors.ts';
import {contactBoxes,lift,localPoint,topOf,soilAnchor,type Layout} from '../bench.ts';

export const probeHead='Probe head';
export const leadPair='Probe leads';
type XZ={x:number;z:number};
type Obstacle=XZ&{w:number;d:number;top:number;round?:boolean};
type Seat=ReturnType<typeof soilAnchor>;

// Convert surrounding solids to the kit's local plane, including when the
// kit is rotated or raised on a support. Both leads must clear each solid.
export function probeObstacles(layout:Layout,key:string):Obstacle[]{
  const base=layout.parts[key],floor=lift(key,base),turned=(base.turn??0)%2;
  const obstacles:Obstacle[]=[];
  for(const [id,p] of Object.entries(layout.parts)){
    if(id===key||p.hidden||id===base.support||id===base.deck)continue;
    if(base.soilSeat?.pot===id){
      // Route above the ceramic rim, not over the top of the foliage.
      obstacles.push({...localPoint(base,p),w:50.5,d:50.5,top:lift(id,p)+87-floor,round:true});
      continue;
    }
    const top=topOf(id,p)-floor;
    if(top<=1.8)continue;
    const boxes=contactBoxes(id,p);
    if(layout.arm&&!layout.parts.armBase&&/^servo[234]?$/.test(id))boxes.shift();
    for(const box of boxes){
      const {x,z}=localPoint(base,box);
      obstacles.push({x,z,w:turned?box.d:box.w,d:turned?box.w:box.d,top});
    }
  }
  return obstacles;
}

// Work in local millimetres so turns, copies and whole-kit moves keep the route.
export function probePaths(kind:ProbeKind,p:SensorOptions,obstacles:Obstacle[]=[],seat?:Seat){
  const {x,z,bx,bz,auto,boxes}=probeParts(kind,p);
  const bends=p.probeBends??(seat?[]:[auto]);
  const knots:T.Vector3[]=[];
  // Insert 42 of the 50 mm of exposed tines. The solder joints and both
  // contacts stay above the soil. Align the broad face with the cable exit.
  const yaw=seat?Math.atan2(seat.x-bx,seat.z-(bz-16.3)):0;
  const header=seat?seat.height+22:0;
  if(seat){
    const dx=-Math.sin(yaw),dz=-Math.cos(yaw);
    const exit=(distance:number,y:number)=>new T.Vector3(seat.x+dx*distance,header+y,seat.z+dz*distance);
    const reach=Math.hypot(seat.x-bx,seat.z-bz+16.3);
    knots.push(exit(0,11.71),exit(0,16.3),exit(Math.min(12,reach*.25),26));
    if(!bends.length){
      const rim=obstacles.find(box=>box.round);
      let run=reach*.48;
      if(rim){
        const along=(rim.x-seat.x)*dx+(rim.z-seat.z)*dz;
        const cross=(rim.x-seat.x)*dz-(rim.z-seat.z)*dx;
        run=Math.min(reach*.86,along+Math.sqrt(Math.max(0,57**2-cross**2)));
      }
      knots.push(exit(run,7),exit(reach-4, -header+37));
    }
  }else knots.push(new T.Vector3(x,3.79,z-11.71),new T.Vector3(x,3.79,z-16.3));
  const indices:number[]=[];
  const first=bends[0],last=bends[bends.length-1];
  const shoulder=(sx:number,sz:number,bend:XZ)=>{
    const height=sz-16.3-bend.z;
    if(height>6&&Math.abs(bend.x-sx)>5)
      knots.push(new T.Vector3(sx+.18*(bend.x-sx),3.1,bend.z+.27*height));
  };
  if(!seat)shoulder(x,z,first);
  for(const bend of bends){
    indices.push(knots.length);
    knots.push(new T.Vector3(bend.x,2.55,bend.z));
  }
  if(last)shoulder(bx,bz,last);
  if(seat)knots.push(new T.Vector3(bx,10,bz-21));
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
  // A vertical plug has no horizontal tangent. Transport the wire pair
  // along the curve and ease any remaining twist into the board connector.
  const normals:T.Vector3[]=[];
  if(seat){
    const side=new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    let lastDir=new T.Vector3(0,1,0);
    const rotation=new T.Quaternion();
    for(const t of times){
      const dir=center.getTangent(t);
      side.applyQuaternion(rotation.setFromUnitVectors(lastDir,dir));
      normals.push(side.clone());lastDir=dir;
    }
    const end=new T.Vector3(-1,0,0);
    const roll=Math.atan2(lastDir.dot(side.clone().cross(end)),side.dot(end));
    normals.forEach((n,i)=>n.applyAxisAngle(center.getTangent(times[i]),roll*T.MathUtils.smoothstep(times[i],.13,.89)));
  }
  for(let i=0;i<=segments;i++){
    const t=times[i],pt=center.getPoint(t),dir=center.getTangent(t);
    const normal=normals[i]??new T.Vector3(-dir.z,0,dir.x).normalize();
    const end=Math.min(i,segments-i);
    if(end<10&&(!seat||i>10)){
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
      const distance=box.round?Math.hypot(pt.x-box.x,pt.z-box.z)-box.w:Math.hypot(dx,dz);
      const ramp=1-T.MathUtils.smoothstep(distance,3.5,13);
      if(ramp>0)pt.y=Math.max(pt.y,2.55+(box.top+1.35-2.55)*ramp*T.MathUtils.smoothstep(end,0,10));
    }
    paths[0].push(pt.clone().addScaledVector(normal,-1.27));
    paths[1].push(pt.clone().addScaledVector(normal,1.27));
  }
  return {paths,indices:indices.map(i=>offsets[i]),yaw,header};
}

function cableGeometry(route:ReturnType<typeof probePaths>){
  const {paths,indices}=route;
  return paths.map(points=>{
    const curve=new T.CatmullRomCurve3(points);
    const geo=new T.TubeGeometry(curve,points.length-1,.72,10,false);
    geo.userData.bendIndices=indices;
    return geo;
  });
}

// Recover the part of the curve under the cursor, including routes that fold
// back on themselves. A second drag near an existing bend edits that bend.
export function cableHandle(mesh:T.Mesh<T.TubeGeometry>,hit:T.Vector3,zoom:number,limit=maxProbeBends){
  const path=mesh.geometry.parameters.path as T.CatmullRomCurve3;
  const indices:number[]=mesh.geometry.userData.bendIndices;
  const local=mesh.worldToLocal(hit.clone());
  let nearest=0,best=Infinity;
  path.points.forEach((pt,i)=>{
    const distance=local.distanceToSquared(pt);
    if(distance<best){best=distance;nearest=i;}
  });
  if(!indices.length)return {slot:0,replace:false};
  const closest=indices.reduce((a,b)=>Math.abs(a-nearest)<Math.abs(b-nearest)?a:b);
  const replace=local.distanceTo(path.points[closest])<=Math.max(5,10/zoom)||indices.length>=limit;
  return {slot:replace?indices.indexOf(closest):indices.filter(i=>i<nearest).length,replace};
}

// Three clones groups with shared geometry. Only dispose geometry we created
// for this instance, never a sibling's live lead.
const routes=new WeakMap<T.Object3D,string>();
export function poseProbe(model:T.Object3D,kind:ProbeKind,p:SensorOptions,obstacles:Obstacle[]=[],seat?:Seat){
  const pair=model.getObjectByName(leadPair)!;
  const key=JSON.stringify([p.probeOffset,p.probeBends,obstacles,seat]);
  const old=routes.get(pair);
  if(key===old)return;
  const {x=0,z=0}=p.probeOffset??{};
  const head=model.getObjectByName(probeHead)!;
  const route=probePaths(kind,p,obstacles,seat);
  if(seat){
    const origin=probeParts(kind,{});
    head.rotation.set(Math.PI/2,route.yaw,0,'YXZ');
    head.position.set(seat.x,route.header,seat.z).sub(
      new T.Vector3(origin.x,3.79,origin.z).applyQuaternion(head.quaternion));
  }else{
    head.rotation.set(0,0,0);
    head.position.set(x,0,z);
  }
  const next=cableGeometry(route);
  pair.children.forEach((child,i)=>{
    const mesh=child as T.Mesh;
    if(old!==undefined)mesh.geometry.dispose();
    mesh.geometry=next[i];
  });
  routes.set(pair,key);
}
