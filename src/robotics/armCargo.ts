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
export type ReleaseCause='opened'|'overload'|'slipped'|'box collision'|'obstacle collision';
export type GripReading={held:number; grams:number; force:number; capacity:number; release?:ReleaseCause};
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

// A grazing corner cannot support a carton. Project the centre of mass
// onto the supporting box and slide an unsupported overhang off its edge.
function overhang(b:Box,base:Box){
  const c=Math.cos(base.yaw),s=Math.sin(base.yaw);
  const u=(b.x-base.x)*c-(b.z-base.z)*s,v=(b.z-base.z)*c+(b.x-base.x)*s;
  const x=Math.abs(u)-boxLength/2,z=Math.abs(v)-boxWidth/2;
  if(Math.max(x,z)<=0)return;
  return x>z?{x:c*Math.sign(u),z:-s*Math.sign(u)}:{x:s*Math.sign(v),z:c*Math.sign(v)};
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
    if(!preserve||boxes.length!==placements.length)reset();
    else boxes.forEach((b,i)=>{b.massGrams=placements[i].massGrams;});
  }
  let held=-1,offset=0,slip=0,previousGrip=-Infinity;
  let release:ReleaseCause|undefined;
  // Keep the payload at the point where the real finger pads contacted it.
  // Snapping the carton to the wrist center made the rendered claw pass
  // through boxes that were a few millimetres off-centre.
  let grasp={x:0,z:0,yaw:0,left:0,right:0};
  function reset(){
    boxes.splice(0,boxes.length,...initial.map(b=>({...b})));
    held=-1;offset=0;slip=0;previousGrip=-Infinity;
    release=undefined;
  }
  function step(pose:Pose,ms:number,grams=25,friction=.65,belts?:Iterable<BeltDrive>,drops?:DropPhysics){
    const p=tool(pose);
    if(held>=0 && pose.grip>=Math.min(grasp.left,grasp.right)){held=-1;release='opened';}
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
        held=i;release=undefined;grasp={...local,left:a,right:d};
        offset=p.y-b.y;slip=0;
        break;
      }
    }
    if(held>=0){left=grasp.left;right=grasp.right;}
    const dt=Number.isFinite(ms)?Math.max(ms,0)/1000:0;
    // Normal force grows with commanded jaw compression, limited by the servo.
    const limit=1.6;
    const force=Math.min(limit,(Math.min(left,right)-pose.grip)*2*39*.55);
    const mass=boxes[held]?.massGrams??grams;
    if(held>=0){
      // Static contact resists release more strongly than pads already sliding.
      const effectiveGrip=slip>0?friction*.85:friction;
      const acceleration=9810-2*effectiveGrip*force*1e6/Math.max(1,mass);
      // While closing, the belt or table still supports the load. A frame
      // with only partial contact pressure must not sink the carton through
      // that surface or consume the available grip before the lift starts.
      const load=boxes[held];
      const supported=closing && load.vy===0 && p.y-offset<=load.y+.01 && (load.y<=.01 ||
        supports.some(s=>Math.abs(s.top-load.y)<=.01 && overlaps(load,s)) ||
        boxes.some(b=>b!==load&&!b.rotation&&Math.abs(b.y+boxHeight-load.y)<=.01&&overlaps(load,b)));
      const before=slip;
      slip=supported?0:Math.max(0,before+acceleration*dt);
      if(!supported){
        const sliding=acceleration<0?Math.min(dt,before/-acceleration):dt;
        offset+=(before+slip)*sliding/2;
      }
      if(offset>boxHeight-2){
        release=mass*.00981>2*friction*limit?'overload':'slipped';
        boxes[held].vy=-slip;held=-1;
      }
    }
    let falling=held>=0&&slip>0;
    // Resolve lower supports first even when users added them in reverse order.
    const bottomUp=boxes.map((_,i)=>i).sort((i,j)=>boxes[i].y-boxes[j].y);
    for(const i of bottomUp){
      const b=boxes[i];
      if(b.rotation)continue; // The 3D contact solver owns this box after discharge.
      const startingY=b.y;
      if(i===held){
        // Sample carried cargo along the move, including fast servo steps.
        // A side impact breaks the grip instead of teleporting onto a stack.
        const targetX=p.x+grasp.x*Math.cos(p.yaw)+grasp.z*Math.sin(p.yaw);
        const targetZ=p.z-grasp.x*Math.sin(p.yaw)+grasp.z*Math.cos(p.yaw);
        const targetYaw=p.yaw+grasp.yaw;
        // Bound travel of the outermost corner, including in-place turns.
        const delta=Math.atan2(Math.sin(targetYaw-b.yaw),Math.cos(targetYaw-b.yaw));
        const travel=Math.hypot(targetX-b.x,targetZ-b.z,p.y-offset-b.y)+Math.abs(delta)*Math.hypot(boxLength,boxWidth)/2;
        const steps=Math.max(1,Math.ceil(travel/2));
        const origin={...b};
        for(let n=1;n<=steps;n++){
          const t=n/steps;
          const candidate={...b,x:origin.x+(targetX-origin.x)*t,z:origin.z+(targetZ-origin.z)*t,
            yaw:origin.yaw+delta*t};
          const bottom=origin.y+(p.y-offset-origin.y)*t;
          const blocked=(top:number)=>top>b.y+.01;
          const hitsBox=boxes.some(o=>o!==b&&!o.rotation&&blocked(o.y+boxHeight)&&o.y<bottom+boxHeight&&overlaps(candidate,o)&&!overlaps(b,o));
          if(hitsBox && bottom>=b.y-1e-6 && Math.hypot(targetX-b.x,targetZ-b.z)<=2 &&
            Math.abs(candidate.yaw-b.yaw)<.001){
            // The same servo angle can span multiple render frames. Keep
            // the flex on a hold as well as a lift. The original grip target
            // still bounds total sideways deflection to 2 mm.
            b.y=bottom;
            continue;
          }
          if(hitsBox||supports.some(s=>blocked(s.top)&&overlaps(candidate,s)&&!overlaps(b,s))){
            release=hitsBox?'box collision':'obstacle collision';
            held=-1;break;
          }
          // A descent can land on a stack and slide off it within one frame.
          // Resolve each contact here to avoid crossing the stack below its top.
          let rest=0;
          if(bottom<b.y){
            for(const s of supports)if(s.top<=b.y+.01&&s.top>bottom&&overlaps(candidate,s))rest=Math.max(rest,s.top);
            for(const o of boxes)if(o!==b&&!o.rotation&&o.y+boxHeight<=b.y+.01&&o.y+boxHeight>bottom&&overlaps(candidate,o))rest=Math.max(rest,o.y+boxHeight);
          }
          Object.assign(b,candidate,{y:Math.max(rest,bottom)});
        }
      }
      let floor=0;
      for(const s of supports)if(overlaps(b,s))floor=Math.max(floor,s.top);
      let slide:ReturnType<typeof overhang>;
      for(const other of boxes){
        const top=other.y+boxHeight;
        if(other===b||other.rotation||top>Math.max(startingY,b.y)+.01||top<floor||!overlaps(b,other))continue;
        if(top>floor){floor=top;slide=overhang(b,other);}
        else if(!overhang(b,other))slide=undefined;
      }
      if(i===held){
        b.y=Math.max(floor,p.y-offset);
        b.vy=0;
      }else{
        b.y=Math.max(floor,b.y+(b.vy-4905*dt)*dt);
        b.vy-=9810*dt;
        if(b.y===floor){
          b.vy=0;
          if(slide&&dt>0){
            const next={...b,x:b.x+slide.x*85*dt,z:b.z+slide.z*85*dt};
            if(!supports.some(s=>s.top>floor+.01&&overlaps(next,s)) &&
              !boxes.some(o=>o!==b&&!o.rotation&&o.y+boxHeight>floor+.01&&o.y<floor+boxHeight&&overlaps(next,o))){
              b.x=next.x;b.z=next.z;falling=true;
            }
          }
        }
        else falling=true;
      }
    }
    if(belts)for(const belt of belts)if(convey(boxes,belt,dt,held,drops))falling=true;
    if(drops?.step(boxes,dt))falling=true;
    const weight=held>=0?mass*.00981:0;
    const loads=[0,weight*Math.abs(pose.cx)/1000,weight*Math.abs(pose.cx-pose.bx)/1000,held>=0?force*.039:0];
    const reading:GripReading={held,grams:held>=0?mass:0,force:held>=0?force:0,
      capacity:held>=0?2*friction*force/.00981:0,release};
    return {held,falling,loads,slip,grip:(left+right)/2,left,right,reading};
  }
  return {boxes,step,reset,configure};
}
