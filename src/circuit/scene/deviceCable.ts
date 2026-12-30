import * as T from 'three';
import {armOrigin,jointIndex} from '../../robotics/armMount.ts';
import {cableFace,hasCable,kindOf,lift,localPoint,worldPoint,type Layout} from '../bench.ts';
import {probeObstacles} from './probeCable.ts';

const V=T.Vector3;
const bundle='Flexible device cable',connector='Loose cable end';

// Keep the detailed imported contacts and moulding. The old GLB baked all
// three wires and an upright plug into the motor in millimetres.
export function prepareServo(group:T.Group){
  const model=group.children[0],plug=new T.Group(),leads=new T.Group();
  plug.name=connector;leads.name=bundle;
  for(const node of [...model.children]){
    if(!(node instanceof T.Mesh))continue;
    if(node.name.startsWith('Female')){
      node.scale.multiplyScalar(1000);
      node.position.set(9,-15.31,-16);
      plug.add(node);
    }else if(node.name.includes('PVC')){
      node.scale.setScalar(1);
      leads.add(node);
    }
  }
  group.add(plug,leads);
}

export function preparePump(group:T.Group,split:T.Group,cord:T.Mesh){
  split.name=connector;
  const leads=new T.Group();leads.name=bundle;
  leads.add(cord);group.add(split,leads);
}

export function cableHit(o:T.Object3D){
  return o.parent?.name===bundle?'bend':o.parent?.name===connector?'end':undefined;
}

// Small conductors are often only a pixel wide. Use their centre lines for
// an extra few pixels of mouse tolerance, never a box around the whole motor.
export function nearCable(group:T.Group,ray:T.Ray,tolerance:number){
  const lead=group.getObjectByName(bundle);
  if(!lead)return;
  const a=new V(),b=new V(),hit=new V();
  let best=tolerance*tolerance;
  let result:{object:T.Mesh<T.TubeGeometry>;point:T.Vector3}|undefined;
  for(const obj of lead.children){
    const mesh=obj as T.Mesh<T.TubeGeometry>;
    const points=(mesh.geometry.parameters.path as T.CatmullRomCurve3).points;
    a.copy(points[0]).applyMatrix4(obj.matrixWorld);
    for(let j=1;j<points.length;j++){
      b.copy(points[j]).applyMatrix4(obj.matrixWorld);
      const dist=ray.distanceSqToSegment(a,b,undefined,hit);
      if(dist<best){
        best=dist;result={object:mesh,point:hit.clone()};
      }
      a.copy(b);
    }
  }
  return result;
}

// Original service loop, before any user bends. It rises over the rim,
// leaving the split leads resting on the mat, even for a submerged pump.
export function pumpLoop(){
  return [[6,46,0],[3.4,53,-2.2],[-8,61,-6],[-22,58,-10],[-31,44,-13],[-28,25,-17],
    [-15,16,-19],[8,15,-21],[25,21,-18],[31,39,-10],[30,56,1],[28,64,18],
    [29,62.5,37],[29,56,46],[28,26,51],[24,7,52],[17,2.6,54],[12,2.35,55]];
}

function deviceObstacles(l:Layout,id:string){
  const p=l.parts[id],kind=kindOf(id);
  const obstacles=probeObstacles(l,id);
  if(kind==='waterPump'){
    // The default service loop passes under the rim before it exits. A
    // rerouted lead drapes over the tank instead of piercing either wall.
    if(p.support&&(p.cableEnd||p.cableBends?.length)){
      obstacles.push({x:0,z:0,w:60,d:42,top:53});
    }else if(p.support){
      for(const side of [-1,1]){
        obstacles.push({x:0,z:side*41,w:60,d:1.35,top:53},{x:side*59,z:0,w:1.35,d:42,top:53});
      }
    }
  }else if((p.cableEnd||p.cableBends?.length)&&jointIndex(l,id)<0){
    obstacles.push({x:5.6,z:-3,w:11.4,d:6.3,top:27});
  }
  return obstacles;
}

export function cableRoute(l:Layout,id:string,obstacles=deviceObstacles(l,id)){
  const p=l.parts[id],kind=kindOf(id);
  if(!hasCable(kind))throw Error('Not a motor cable');
  const servo=kind==='servo',face=cableFace(kind,p),bends=p.cableBends??[];
  const tip=(z:number,y=face.y,x=0)=>{
    const a=worldPoint(face,{x,z});
    return new V(a.x,y,a.z);
  };
  const flat=face.y-(servo ? .53 : .68);
  const arm=jointIndex(l,id),base=armOrigin(l);
  const axis=(x:number,z:number)=>localPoint(p,worldPoint({...p,turn:base.turn},{x,z}));
  const knots:T.Vector3[]=[],user:number[]=[];
  const original=!bends.length&&!p.cableEnd;
  if(arm>=0){
    // Fixed strain relief on the frame. The moving section stays on the rig.
    const start=localPoint(p,worldPoint(base,{x:13-10*arm,z:54}));
    const exit=axis(0,1);
    knots.push(new V(start.x,7-lift(id,p),start.z),new V(start.x+exit.x*7,3,start.z+exit.z*7));
  }else if(servo){
    knots.push(new V(-6.58,3.62,-3),new V(-11.5,3.5,-3));
    if(original)knots.push(new V(-17.5,1.58,-8.1),new V(-22,1.2,-6),new V(-21,1.1,-1.6),new V(-16.6,1.1,-.2));
  }else if(original){
    const loop=pumpLoop();
    loop.forEach(([x,y,z],i)=>knots.push(new V(x,y+(face.y-2.3)*T.MathUtils.smoothstep(i,14,17),z)));
  }else{
    const toward=bends[0]??tip(-14);
    const direction=new V(toward.x-6,0,toward.z).normalize();
    knots.push(new V(6,46,0),new V(6,54,0).addScaledVector(direction,1.3),new V(6,61,0).addScaledVector(direction,9));
  }
  for(const b of bends){
    user.push(knots.length);
    const overTank=!servo&&p.support&&Math.abs(b.x)<64&&Math.abs(b.z)<46;
    knots.push(new V(b.x,overTank?58:flat,b.z));
  }
  if(servo){
    const from=localPoint(face,knots.at(-1)!);
    // Ease a lateral approach through a quarter turn, letting all three
    // jackets fan out to the 2.54 mm socket pitch behind the plug.
    if(!original&&Math.abs(from.x)>8&&from.z>-26){
      const sign=Math.sign(from.x);
      knots.push(tip(-20,flat,sign*7),tip(-18.7,flat,sign*2.4));
    }
    knots.push(tip(original&&arm<0?-15:-16.5,flat),tip(-13.7,face.y-.2),tip(-10.65));
  }else if(!original){
    const back=tip(-13);
    if(!bends.length){
      const arc=back.clone().lerp(knots[2],.46);
      arc.y=58;arc.x-=12;
      knots.push(arc);
    }
    knots.push(tip(-17,face.y+4),back,tip(-10,face.y+.05));
  }
  const curve=new T.CatmullRomCurve3(knots);
  const samples:T.Vector3[]=[],offsets:number[]=[];
  if(!original&&!servo)obstacles=[...obstacles,{x:6,z:0,w:12.5,d:12.5,top:47}];
  for(let i=0;i<knots.length-1;i++){
    offsets.push(samples.length);
    const steps=Math.min(140,Math.max(servo?16:10,Math.ceil(knots[i].distanceTo(knots[i+1])/1.4)));
    for(let j=0;j<steps;j++)samples.push(curve.getPoint((i+j/steps)/(knots.length-1)));
  }
  samples.push(knots.at(-1)!);
  // Clearance is measured from the centre of the ribbon, not each wire.
  // Apply the same height to all cores so they remain side by side.
  const paths:T.Vector3[][]=servo?[[],[],[]]:[[]];
  const side=tip(0,0,1).sub(tip(0,0));
  const startSide=arm>=0?axis(1,0):{x:0,z:1};
  const n=new V();
  const pad=servo?2.15:1.55;
  // A nearby solid only requires a ramp if the wire actually crosses it.
  // This keeps the first centimetre of the servo lead on the work surface.
  obstacles=obstacles.filter(box=>samples.some((pt,i)=>i>=10&&i<samples.length-6&&
    Math.abs(pt.x-box.x)<box.w+pad&&Math.abs(pt.z-box.z)<box.d+pad&&pt.y<box.top+1.45));
  samples.forEach((point,i)=>{
    const left=samples.length-1-i;
    const edge=Math.min(left,i);
    point.y=Math.max(point.y,flat-.16);
    for(const box of obstacles){
      const dx=Math.abs(point.x-box.x),dz=Math.abs(point.z-box.z);
      if(dx>box.w+13||dz>box.d+13)continue;
      const dist=Math.hypot(Math.max(0,dx-box.w),Math.max(0,dz-box.d));
      const ramp=(1-T.MathUtils.smoothstep(dist,pad,pad+Math.min(10,box.top*.45)))*
        T.MathUtils.smoothstep(edge,0,8);
      point.y=Math.max(point.y,flat+(box.top+1.45-flat)*ramp);
    }
    if(!servo){
      // Fair sharp height changes over a rim, with the plug fixed at the end.
      paths[0].push(point);return;
    }
    const dir=samples[Math.min(i+1,samples.length-1)].clone().sub(samples[Math.max(0,i-1)]);
    n.set(dir.z,0,-dir.x).normalize();
    if(i<10)n.lerp(new V(startSide.x,0,startSide.z),1-T.MathUtils.smoothstep(i,1,10)).normalize();
    if(left<12)n.lerp(side,1-T.MathUtils.smoothstep(left,1,12)).normalize();
    const spread=1.43+1.11*(1-T.MathUtils.smoothstep(left,1,18));
    for(let j=0;j<3;j++)paths[j].push(point.clone().addScaledVector(n,(j-1)*spread));
  });
  if(!servo&&!original){
    const line=paths[0];
    for(let pass=0;pass<8;pass++){
      const y=line.map(v=>v.y);
      for(let i=1;i<line.length-1;i++){
        const avg=(y[i-1]+2*y[i]+y[i+1])*.25;
        line[i].y=Math.max(avg,y[i]-.12);
      }
    }
  }
  return {paths,indices:user.map(i=>offsets[i])};
}

const previous=new WeakMap<T.Object3D,string>();
export function poseCable(group:T.Group,l:Layout,id:string){
  const p=l.parts[id],kind=kindOf(id);
  if(!hasCable(kind))return;
  const leads=group.getObjectByName(bundle)!,plug=group.getObjectByName(connector)!;
  const obstacles=deviceObstacles(l,id);
  const arm=jointIndex(l,id);
  const face=cableFace(kind,p);
  const key=JSON.stringify([face,p.cableBends,obstacles,arm>=0&&[arm,p.x,p.z,p.turn,armOrigin(l)]]);
  const old=previous.get(leads);
  if(old===key)return;
  const servo=kind==='servo';
  plug.position.set(face.x,face.y,face.z);
  plug.rotation.set(servo?Math.PI/2:0,-face.turn*Math.PI/2,0,'YXZ');
  const {paths,indices}=cableRoute(l,id,obstacles);
  leads.children.forEach((obj,j)=>{
    const wire=obj as T.Mesh;
    const path=paths[j];
    const g=new T.TubeGeometry(new T.CatmullRomCurve3(path),path.length-1,servo ? .645 : 1.12,10);
    g.userData.bendIndices=indices;
    // New servos are clones and may still share the template geometry.
    if(old!==undefined||!servo)wire.geometry.dispose();
    wire.geometry=g;
  });
  previous.set(leads,key);
}
