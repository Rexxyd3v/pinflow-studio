import {armPose} from './robotArm.ts';

export const boxHeight=59;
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

// Positions in millimetres relative to the base. Cargo stays upright.
export function armCargo(){
  const boxes=pickups.map(start);
  let held=-1,offset=0,previous=-1,slip=0;
  function reset(){
    boxes.forEach((b,i)=>Object.assign(b,start(pickups[i])));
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
      if(i===held)Object.assign(b,{x:p.x,z:p.z,yaw:p.yaw});
      let floor=0;
      for(const other of boxes)if(other!==b&&other.y<b.y&&Math.hypot(other.x-b.x,other.z-b.z)<boxWidth)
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
  return {boxes,step,reset};
}
