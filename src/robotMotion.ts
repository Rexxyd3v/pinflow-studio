import {boundsOf,kindOf,type Layout,type Point} from './bench.ts';
export type Pose={x:number;z:number;angle:number};
type Box=Pose&{w:number;d:number};
function axes(angle:number){return [{x:Math.cos(angle),z:Math.sin(angle)},{x:-Math.sin(angle),z:Math.cos(angle)}];}
function overlap(a:Box,b:Box){
  const aa=axes(a.angle),bb=axes(b.angle),delta={x:b.x-a.x,z:b.z-a.z};
  const dot=(u:Point|{x:number;z:number},v:{x:number;z:number})=>u.x*v.x+u.z*v.z;
  return [...aa,...bb].every(n=>Math.abs(dot(delta,n))<
    a.w*Math.abs(dot(aa[0],n))+a.d*Math.abs(dot(aa[1],n))+
    b.w*Math.abs(dot(bb[0],n))+b.d*Math.abs(dot(bb[1],n))+.4);
}
export function initialPose(layout:Layout,key:string):Pose {
  const p=layout.parts[key];
  return {x:p.x,z:p.z,angle:(p.turn??0)*Math.PI/2};
}
export function moveRobot(layout:Layout,key:string,pose:Pose,linear:number,yaw:number,dt:number){
  const [w,d]=boundsOf(key);
  const obstacles=Object.entries(layout.parts).filter(([id,p])=>!p.hidden&&id!==key&&p.deck!==key&&!p.holes&&
    !['encoderDisc','motorBracket','spacer'].includes(kindOf(id))).map(([id,p])=>({
      x:p.x,z:p.z,angle:(p.turn??0)*Math.PI/2,w:boundsOf(id)[0],d:boundsOf(id)[1],
    }));
  const clear=(p:Pose)=>Math.abs(p.x)+w<=290&&Math.abs(p.z)+d<=290&&obstacles.every(o=>!overlap({...p,w,d},o));
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(linear)*dt/1.5,Math.abs(yaw)*dt/.025)));
  let next=pose;
  for(let i=0;i<steps;i++){
    const a=next.angle+yaw*dt/steps;
    const trial={x:next.x-linear*Math.cos((next.angle+a)/2)*dt/steps,
      z:next.z-linear*Math.sin((next.angle+a)/2)*dt/steps,angle:a};
    if(!clear(trial))return {pose:next,collision:true};
    next=trial;
  }
  return {pose:next,collision:false};
}


// Approximate assembled mass (grams) and centre of gravity relative to the axle frame.
export function vehicleMass(layout:Layout,key:string){
  const chassis=layout.parts[key],angle=-(chassis.turn??0)*Math.PI/2;
  const gram:Record<string,number>={chassisTwo:65,chassisFour:135,ttMotor:30,wheel:38,
    caster:22,uno:25,nano:7,breadboard:16,halfboard:45,fullboard:95,servo:9,sonar:9,
    buck:19,driver:5,espDev:12,nodeMcu:12,lcd:35,spacer:3,relay:16};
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
