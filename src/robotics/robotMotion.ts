import {insideMat} from '../circuit/mat.ts';
import {casterX,boundsOf,contactBoxes,contactGap,kindOf,type Layout,type Point} from '../circuit/bench.ts';
export type Pose={x:number;z:number;angle:number};
type Box=Pose&{w:number;d:number};
function axes(angle:number){return [{x:Math.cos(angle),z:Math.sin(angle)},{x:-Math.sin(angle),z:Math.cos(angle)}];}
function overlap(a:Box,b:Box){
  // Reject distant pairs before allocating SAT axes for every wheel and sensor.
  const reach=a.w+a.d+b.w+b.d+contactGap;
  if(Math.abs(a.x-b.x)>reach||Math.abs(a.z-b.z)>reach)return false;
  const aa=axes(a.angle),bb=axes(b.angle),delta={x:b.x-a.x,z:b.z-a.z};
  const dot=(u:Point|{x:number;z:number},v:{x:number;z:number})=>u.x*v.x+u.z*v.z;
  return [...aa,...bb].every(n=>Math.abs(dot(delta,n))<
    a.w*Math.abs(dot(aa[0],n))+a.d*Math.abs(dot(aa[1],n))+
    b.w*Math.abs(dot(bb[0],n))+b.d*Math.abs(dot(bb[1],n))+contactGap-1e-7);
}
export function initialPose(layout:Layout,key:string):Pose {
  const p=layout.parts[key];
  return {x:p.x,z:p.z,angle:(p.turn??0)*Math.PI/2};
}
// Pose belongs to the drive, not to the particular editor layout object.
export function restartMotion(previous:Layout,next:Layout,key:string,pose:Pose|undefined){
  const a=previous.parts[key],b=next.parts[key];
  if(!a||!b||!pose||a.x!==b.x||a.z!==b.z||(a.turn??0)!==(b.turn??0))return true;
  if(previous.matSize===next.matSize||!next.matSize||next.matSize==='full')return false;
  const [w,d]=boundsOf(key),c=Math.abs(Math.cos(pose.angle)),s=Math.abs(Math.sin(pose.angle));
  return !insideMat(next.matSize,pose,w*c+d*s,d*c+w*s);
}
export type VehicleStep={key:string;pose:Pose;velocity:Speed};
export type MoveResult={pose:Pose;collision:boolean;edge:boolean};

// Keep the plate as the primary hull. Only protruding attachments need
// separate contact tests (including wheels, sensor bars and overhung packs).
function outline(layout:Layout,key:string){
  const base=initialPose(layout,key),[w,d]=boundsOf(key);
  const c=Math.cos(base.angle),s=Math.sin(base.angle);
  const extra:Box[]=[];
  for(const [id,p] of Object.entries(layout.parts)){
    if(p.hidden||p.deck!==key)continue;
    for(const b of contactBoxes(id,p)){
      const dx=b.x-base.x,dz=b.z-base.z;
      const x=c*dx+s*dz,z=-s*dx+c*dz;
      const [hw,hd]=Math.abs(c)>.5?[b.w,b.d]:[b.d,b.w];
      if(Math.abs(x)+hw>w+.001||Math.abs(z)+hd>d+.001)extra.push({x,z,w:hw,d:hd,angle:0});
    }
  }
  return (p:Pose)=>{
    const co=Math.cos(p.angle),si=Math.sin(p.angle);
    return [{...p,w,d},...extra.map(b=>({...b,x:p.x+co*b.x-si*b.z,z:p.z+si*b.x+co*b.z,angle:p.angle}))];
  };
}
const intersects=(a:Box[],b:Box[])=>a.some(u=>b.some(v=>overlap(u,v)));

// Rebuild only when parts or vehicle membership change. Positions stay local to each deck.
export function fleetGeometry(layout:Layout,keys:Iterable<string>){
  const ids=new Set(keys);
  const obstacles:Box[]=[];
  for(const [id,p] of Object.entries(layout.parts)){
    if(p.hidden||ids.has(id)||(p.deck&&ids.has(p.deck))||p.holes||
      ['encoderDisc','motorBracket','spacer'].includes(kindOf(id)))continue;
    for(const box of contactBoxes(id,p))obstacles.push({...box,angle:0});
  }
  const shapes=new Map(Array.from(ids,key=>[key,outline(layout,key)] as const));
  return {obstacles,shapes};
}

// Split expensive frames for contact accuracy, including the fractional tail
// so a steady drive travels the same distance per millisecond at 60 and 144 Hz.
export function advanceDriveTime(ms:number,step:(dt:number)=>void){
  if(!Number.isFinite(ms))return;
  while(ms>10){step(10);ms-=10;}
  if(ms>0)step(ms);
}

// Advance the entire fleet against one snapshot. Retest after a vehicle stops:
// an obstacle ahead of a convoy can block the vehicles behind it on this tick.
export function moveFleet(layout:Layout,vehicles:readonly VehicleStep[],dt:number,
  geometry=fleetGeometry(layout,vehicles.map(v=>v.key))){
  if(!Number.isFinite(dt)||dt<0)dt=0;
  const {obstacles,shapes}=geometry;
  let steps=1;
  const results=new Map<string,MoveResult>();
  const bodies=vehicles.map(({key,pose,velocity:{linear,yaw}})=>{
    const shape=shapes.get(key)!;
    if(!Number.isFinite(linear)||!Number.isFinite(yaw))linear=yaw=0;
    // Limit the arc swept by the farthest protruding part, including tight turns.
    const radius=yaw?shape(pose).reduce((r,b)=>Math.max(r,Math.hypot(b.x-pose.x,b.z-pose.z)+Math.hypot(b.w,b.d)),0):0;
    steps=Math.max(steps,Math.ceil((Math.abs(linear)+Math.abs(yaw)*radius)*dt/1.5));
    const result={pose,collision:false,edge:false};
    results.set(key,result);
    return {result,shape,linear,yaw};
  });
  const h=dt/steps;
  for(let i=0;i<steps;i++){
    let moving=false;
    const predicted=bodies.map(({result,shape,linear,yaw})=>{
      const p=result.pose;
      if(result.collision||(!linear&&!yaw))return shape(p);
      const angle=p.angle+yaw*h,mid=(p.angle+angle)/2;
      const trial={x:p.x-linear*Math.cos(mid)*h,z:p.z-linear*Math.sin(mid)*h,angle};
      const hull=shape(trial);
      if(layout.matSize&&layout.matSize!=='full'){
        const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
        result.edge=hull.some(b=>!insideMat(layout.matSize!,b,b.w*c+b.d*s,b.d*c+b.w*s));
      }
      if(result.edge||intersects(hull,obstacles)){
        result.collision=true;
        return shape(p);
      }
      moving=true;
      return hull;
    });
    if(!moving)break;
    // Resolve pairs together, without giving the first board priority. A car
    // pulling away can continue when another catches up from behind.
    const advancing=(n:number)=>!bodies[n].result.collision&&!!(bodies[n].linear||bodies[n].yaw);
    const previous=(n:number)=>bodies[n].shape(bodies[n].result.pose);
    while(predicted.length>1){
      const stop=new Set<number>();
      for(let a=0;a<bodies.length;a++)for(let b=a+1;b<bodies.length;b++){
        if((!advancing(a)&&!advancing(b))||!intersects(predicted[a],predicted[b]))continue;
        const hitsA=advancing(a)&&intersects(predicted[a],previous(b));
        const hitsB=advancing(b)&&intersects(predicted[b],previous(a));
        if(advancing(a)&&(hitsA||!hitsB))stop.add(a);
        if(advancing(b)&&(hitsB||!hitsA))stop.add(b);
      }
      if(!stop.size)break;
      for(const n of stop){
        bodies[n].result.collision=true;
        predicted[n]=previous(n);
      }
    }
    for(let n=0;n<bodies.length;n++)if(advancing(n)){
      const {x,z,angle}=predicted[n][0];
      bodies[n].result.pose={x,z,angle};
    }
  }
  return results;
}

export function moveRobot(layout:Layout,key:string,pose:Pose,linear:number,yaw:number,dt:number){
  return moveFleet(layout,[{key,pose,velocity:{linear,yaw}}],dt).get(key)!;
}

// Use the actual displacement of the caster mount, including rotation about
// the chassis centre. A blocked chassis cannot drive the passive roller.
export function casterStep(before:Pose,after:Pose,swivel:number,dt:number){
  const mid=(after.angle+before.angle)/2;
  const dx=after.x-before.x,dz=after.z-before.z;
  const forward=-dx*Math.cos(mid)-dz*Math.sin(mid);
  const side=-dx*Math.sin(mid)+dz*Math.cos(mid)+2*casterX*Math.sin((after.angle-before.angle)/2);
  const travel=Math.hypot(forward,side);
  if(travel<1e-8)return {swivel,roll:0};
  const error=Math.atan2(side,forward)-swivel;
  const angle=swivel+Math.atan2(Math.sin(error),Math.cos(error))*(-Math.expm1(-14*dt));
  return {swivel:angle,roll:(forward*Math.cos(angle)+side*Math.sin(angle))/13};
}

// Approximate assembled mass (grams) and centre of gravity relative to the axle frame.
export function vehicleMass(layout:Layout,key:string){
  const chassis=layout.parts[key],angle=-(chassis.turn??0)*Math.PI/2;
  // Net cut areas of the 3 mm acrylic plates, at 1.18 g/cm³.
  const gram:Record<string,number>={chassisTwo:57,chassisFour:178,ttMotor:30,wheel:38,
    caster:22,uno:25,nano:7,breadboard:16,halfboard:45,fullboard:95,servo:9,sonar:9,
    buck:19,driver:5,espDev:12,nodeMcu:12,wroomU:12,lcd:35,spacer:3,relay:16};
  let mass=0,x=0,z=0;
  for(const [id,p] of Object.entries(layout.parts)){
    if(p.hidden||(id!==key&&p.deck!==key))continue;
    const k=kindOf(id),cells=({battery:1,batteryPair:2,batteryTriple:3,batteryQuad:4} as Record<string,number>)[k];
    const weight=cells?7*cells+45*(p.cells??cells):gram[k]??1;
    mass+=weight;x+=weight*(p.x-chassis.x);z+=weight*(p.z-chassis.z);
  }
  return {mass,x:(x*Math.cos(angle)-z*Math.sin(angle))/mass,z:(x*Math.sin(angle)+z*Math.cos(angle))/mass};
}
export type Speed={linear:number;yaw:number};
export function advanceVehicle(old:Speed,target:Speed,body:ReturnType<typeof vehicleMass>,grip:number,dt:number){
  const balance=Math.max(.35,1-Math.abs(body.z)/100-Math.abs(body.x)/240);
  const traction=9810*grip*balance;
  const acceleration=Math.min(traction,1400000/body.mass);
  function toward(v:number,goal:number,step:number){return v+Math.min(step,Math.max(-step,goal-v));}
  const braking=old.linear*(target.linear-old.linear)<0;
  const linear=toward(old.linear,target.linear,(braking?Math.min(traction,acceleration*1.5):acceleration)*dt);
  const yaw=toward(old.yaw,target.yaw,dt*acceleration/85);
  return {linear,yaw};
}
