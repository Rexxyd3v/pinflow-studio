import {armPose} from './robotArm.ts';

export const boxHeight=54;
export const boxLength=32;
export const boxWidth=22;
export const pickups=[66,90,114];
type Pose=ReturnType<typeof armPose>;
function tool({yaw,cx,cy}:Pose){
  const radius=72-cx;
  return {x:-radius*Math.cos(yaw),z:radius*Math.sin(yaw),y:cy-28.6,yaw};
}
function start(base:number){
  const p=tool(armPose([base,90,0,0]));
  return {...p,y:0,vy:0};
}

type Box=ReturnType<typeof start>;
export type CargoSupport={x:number;z:number;w:number;d:number;top:number};
// Separating axes of the two oriented footprints. Near misses at the
// corners must not create a 52 mm step underneath a falling carton.
function overlaps(a:Box,b:Box|CargoSupport){
  const yaw='yaw' in b?b.yaw:0;
  const w='w' in b?b.w:boxLength/2,d='d' in b?b.d:boxWidth/2;
  const extent=(t:number,x:number,z:number)=>Math.abs(Math.cos(t))*x+Math.abs(Math.sin(t))*z;
  for(const angle of [a.yaw,a.yaw+Math.PI/2,yaw,yaw+Math.PI/2]){
    const distance=Math.abs((a.x-b.x)*Math.cos(angle)-(a.z-b.z)*Math.sin(angle));
    if(distance>=extent(angle-a.yaw,boxLength/2,boxWidth/2)+extent(angle-yaw,w,d)-.01)return false;
  }
  return true;
}

// Positions in millimetres relative to the base. Cargo stays upright.
export function armCargo(){
  let initial=pickups.map(start);
  let supports:CargoSupport[]=[];
  const boxes=initial.map(b=>({...b}));
  function configure(placements:Box[],surfaces:CargoSupport[]){
    initial=placements;supports=surfaces;
    reset();
  }
  let held=-1,offset=0,previous=-1,slip=0;
  function reset(){
    boxes.splice(0,boxes.length,...initial.map(b=>({...b})));
    held=-1;previous=-1;slip=0;
  }
  function step(pose:Pose,ms:number,grams=25,friction=.65){
    const p=tool(pose);
    // Opposing rubber pads at 39 mm from the two gear pivots.
    const gap=10+4.6*Math.cos(pose.grip)+39*Math.sin(pose.grip);
    const contact=Math.asin((boxWidth/2-10)/Math.hypot(39,4.6))-Math.atan2(4.6,39);
    if(held>=0 && gap>boxWidth/2+1)held=-1;
    if(held<0 && previous>boxWidth/2 && gap<=boxWidth/2){
      held=boxes.findIndex(b=>Math.abs(b.vy)<.01 && Math.hypot(p.x-b.x,p.z-b.z)<7 &&
        p.y-b.y>=9 && p.y-b.y<=boxHeight-2);
      if(held>=0&&boxes.some((b,i)=>i!==held&&b.y>boxes[held].y&&overlaps(b,boxes[held])))held=-1;
      if(held>=0){offset=p.y-boxes[held].y;slip=0;}
    }
    previous=gap;
    const dt=Math.min(ms,50)/1000;
    // Normal force grows with commanded jaw compression, limited by the servo.
    const force=Math.min(1.6,Math.max(0,boxWidth/2-gap)*.55);
    if(held>=0){
      const acceleration=9810-2*friction*force*1e6/Math.max(1,grams);
      slip=Math.max(0,slip+acceleration*dt);
      offset+=slip*dt;
      if(offset>boxHeight-2){boxes[held].vy=-slip;held=-1;}
    }
    let falling=held>=0&&slip>0;
    for(const [i,b] of boxes.entries()){
      if(i===held){
        // Sample carried cargo along the move, including fast servo steps.
        // A side impact breaks the grip instead of teleporting onto a stack.
        const steps=Math.max(1,Math.ceil(Math.hypot(p.x-b.x,p.z-b.z)/3));
        const origin={...b};
        for(let n=1;n<=steps;n++){
          const t=n/steps;
          const candidate={...b,x:origin.x+(p.x-origin.x)*t,z:origin.z+(p.z-origin.z)*t,
            yaw:origin.yaw+(p.yaw-origin.yaw)*t};
          const bottom=origin.y+(p.y-offset-origin.y)*t;
          const blocked=(top:number)=>top>Math.max(b.y,bottom)+.01;
          if(supports.some(s=>blocked(s.top)&&overlaps(candidate,s)&&!overlaps(b,s))||
             boxes.some(o=>o!==b&&blocked(o.y+boxHeight)&&o.y<bottom+boxHeight&&overlaps(candidate,o)&&!overlaps(b,o))){
            held=-1;break;
          }
          Object.assign(b,candidate,{y:Math.max(0,bottom)});
        }
      }
      let floor=0;
      for(const s of supports)if(overlaps(b,s))floor=Math.max(floor,s.top);
      for(const other of boxes)if(other!==b&&other.y<b.y&&overlaps(b,other))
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
    const weight=held>=0?grams*.00981:0;
    const loads=[0,weight*Math.abs(pose.cx)/1000,weight*Math.abs(pose.cx-pose.bx)/1000,held>=0?force*.039:0];
    return {held,falling,loads,slip,grip:held<0?pose.grip:contact};
  }
  return {boxes,step,reset,configure};
}
