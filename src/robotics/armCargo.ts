import {carton,convey,type BeltDrive,type BeltLoad,type DropPhysics} from './conveyor.ts';
import {armPose} from './robotArm.ts';

export const boxHeight=carton.height;
export const boxLength=carton.length;
export const boxWidth=carton.width;
export const pickups=[66,90,114];
// Each rubber tooth is an oriented rectangle in the plane of the fingers.
// These dimensions also drive the meshes in armRig.
export const pad={reach:[30,33.8,37.6,41.4,45.2],depth:6.5,width:2.7,length:3.6,angle:Math.PI/4};
type Pose=ReturnType<typeof armPose>;
function tool({yaw,cx,cy}:Pose){
  const radius=72-cx;
  return {x:-radius*Math.cos(yaw),z:radius*Math.sin(yaw),y:cy-28.6,yaw};
}
function start(base:number){
  const p=tool(armPose([base,90,0,0]));
  return {...p,y:0,vy:0};
}

type Box=BeltLoad&{vy:number};
type Footprint={x:number;z:number;w:number;d:number;yaw?:number};
export type CargoSupport=Footprint&{top:number};
// Separating axes of the two oriented footprints. Near misses at the
// corners must not create a 52 mm step underneath a falling carton.
function overlaps(a:Pick<Box,'x'|'z'|'yaw'>,b:Box|Footprint){
  const yaw=b.yaw??0;
  const w='w' in b?b.w:boxLength/2,d='d' in b?b.d:boxWidth/2;
  const extent=(t:number,x:number,z:number)=>Math.abs(Math.cos(t))*x+Math.abs(Math.sin(t))*z;
  for(const angle of [a.yaw,a.yaw+Math.PI/2,yaw,yaw+Math.PI/2]){
    const distance=Math.abs((a.x-b.x)*Math.cos(angle)-(a.z-b.z)*Math.sin(angle));
    if(distance>=extent(angle-a.yaw,boxLength/2,boxWidth/2)+extent(angle-yaw,w,d)-.01)return false;
  }
  return true;
}

// The carton is in the wrist's coordinate system. Solve each finger's
// first contact separately so a turned or off-centre box retains its pose.
function padLimit(box:Pick<Box,'x'|'z'|'yaw'>,side:number,command:number){
  function touches(angle:number){
    const c=Math.cos(angle),s=Math.sin(angle);
    return pad.reach.some(r=>overlaps(box,{
      x:39-r*c+pad.depth*s,z:side*(10+pad.depth*c+r*s),
      yaw:side*angle+pad.angle,w:pad.width/2,d:pad.length/2
    }));
  }
  if(!touches(command))return command;
  let lo=command,hi=.28;
  for(let i=0;i<12;i++){
    const mid=(lo+hi)/2;
    if(touches(mid))lo=mid;else hi=mid;
  }
  return hi;
}

// Positions in millimetres relative to the base. Gripped cartons stay upright.
export function armCargo(){
  let initial=pickups.map(start);
  let supports:CargoSupport[]=[];
  const boxes:Box[]=initial.map(b=>({...b}));
  function configure(placements:Box[],surfaces:CargoSupport[],preserve=false){
    initial=placements;supports=surfaces;
    if(!preserve)reset();
  }
  let held=-1,offset=0,slip=0,previousGrip=-Infinity;
  // Keep the payload at the point where the real finger pads contacted it.
  // Snapping the carton to the wrist center made the rendered claw pass
  // through boxes that were a few millimetres off-centre.
  let grasp={x:0,z:0,yaw:0,left:0,right:0};
  function reset(){
    boxes.splice(0,boxes.length,...initial.map(b=>({...b})));
    held=-1;offset=0;slip=0;previousGrip=-Infinity;
  }
  function step(pose:Pose,ms:number,grams=25,friction=.65,belts?:Iterable<BeltDrive>,drops?:DropPhysics){
    const p=tool(pose);
    if(held>=0 && pose.grip>=Math.min(grasp.left,grasp.right))held=-1;
    // Allow the pads to settle off-centre during closure. A stationary or
    // opening claw must never pick up a box after a miss or a lost grip.
    const closing=pose.grip<previousGrip-1e-6;
    previousGrip=pose.grip;
    let left=pose.grip,right=pose.grip;
    if(held<0){
      for(const [i,b] of boxes.entries()){
        if(b.rotation||Math.abs(b.vy)>=.01||p.y-b.y<9||p.y-b.y>boxHeight-2)continue;
        const dx=b.x-p.x,dz=b.z-p.z;
        const along=dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw);
        const across=dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw);
        if(Math.abs(along)>19||Math.abs(across)>boxWidth/2)continue;
        const local={x:along,z:across,yaw:b.yaw-p.yaw};
        const a=padLimit(local,-1,pose.grip),d=padLimit(local,1,pose.grip);
        left=Math.max(left,a);right=Math.max(right,d);
        if(!closing||Math.min(a,d)<=pose.grip)continue;
        if(boxes.some(o=>o!==b&&!o.rotation&&o.y>b.y&&overlaps(b,o)))continue;
        held=i;grasp={...local,left:a,right:d};
        offset=p.y-b.y;slip=0;
        break;
      }
    }
    if(held>=0){left=grasp.left;right=grasp.right;}
    const dt=Math.min(ms,50)/1000;
    // Normal force grows with commanded jaw compression, limited by the servo.
    const force=Math.min(1.6,(Math.min(left,right)-pose.grip)*2*39*.55);
    const mass=boxes[held]?.massGrams??grams;
    if(held>=0){
      const acceleration=9810-2*friction*force*1e6/Math.max(1,mass);
      slip=Math.max(0,slip+acceleration*dt);
      offset+=slip*dt;
      if(offset>boxHeight-2){boxes[held].vy=-slip;held=-1;}
    }
    let falling=held>=0&&slip>0;
    for(const [i,b] of boxes.entries()){
      if(b.rotation)continue; // The 3D contact solver owns this box after discharge.
      if(i===held){
        // Sample carried cargo along the move, including fast servo steps.
        // A side impact breaks the grip instead of teleporting onto a stack.
        const targetX=p.x+grasp.x*Math.cos(p.yaw)+grasp.z*Math.sin(p.yaw);
        const targetZ=p.z-grasp.x*Math.sin(p.yaw)+grasp.z*Math.cos(p.yaw);
        const targetYaw=p.yaw+grasp.yaw;
        const steps=Math.max(1,Math.ceil(Math.hypot(targetX-b.x,targetZ-b.z)/3));
        const origin={...b};
        for(let n=1;n<=steps;n++){
          const t=n/steps;
          const candidate={...b,x:origin.x+(targetX-origin.x)*t,z:origin.z+(targetZ-origin.z)*t,
            yaw:origin.yaw+(targetYaw-origin.yaw)*t};
          const bottom=origin.y+(p.y-offset-origin.y)*t;
          const blocked=(top:number)=>top>Math.max(b.y,bottom)+.01;
          const hitsBox=boxes.some(o=>o!==b&&!o.rotation&&blocked(o.y+boxHeight)&&o.y<bottom+boxHeight&&overlaps(candidate,o)&&!overlaps(b,o));
          if(hitsBox && bottom>b.y && Math.hypot(candidate.x-b.x,candidate.z-b.z)<=2 &&
            Math.abs(candidate.yaw-b.yaw)<.001){
            // On a vertical pickup the elbow follows a shallow arc. Let the
            // pads flex up to 2 mm while the carton slides up its neighbour.
            // Keep the original grip target so the allowance cannot accumulate.
            b.y=bottom;
            continue;
          }
          if(hitsBox||supports.some(s=>blocked(s.top)&&overlaps(candidate,s)&&!overlaps(b,s))){
            held=-1;break;
          }
          Object.assign(b,candidate,{y:Math.max(0,bottom)});
        }
      }
      let floor=0;
      for(const s of supports)if(overlaps(b,s))floor=Math.max(floor,s.top);
      for(const other of boxes)if(other!==b&&!other.rotation&&other.y<b.y&&overlaps(b,other))
        floor=Math.max(floor,other.y+boxHeight);
      if(i===held){
        b.y=Math.max(floor,p.y-offset);
        b.vy=0;
      }else{
        b.vy-=9810*dt;
        b.y=Math.max(floor,b.y+b.vy*dt);
        if(b.y===floor)b.vy=0;
        else falling=true;
      }
    }
    if(belts)for(const belt of belts)if(convey(boxes,belt,dt,held,drops))falling=true;
    if(drops?.step(boxes,dt))falling=true;
    const weight=held>=0?mass*.00981:0;
    const loads=[0,weight*Math.abs(pose.cx)/1000,weight*Math.abs(pose.cx-pose.bx)/1000,held>=0?force*.039:0];
    return {held,falling,loads,slip,grip:(left+right)/2,left,right};
  }
  return {boxes,step,reset,configure};
}
