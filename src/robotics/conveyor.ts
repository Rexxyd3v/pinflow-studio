// Millimetres. The drive drum is coupled to the 3–6 V gearmotor via a 3:1 reduction.
export const belt={axis:136,radius:12.5,height:60,halfWidth:33,stop:131,ratio:3};
export const beltSpeed=(rpm:number)=>rpm*Math.PI*2*belt.radius/(60*belt.ratio);
export const beltSeats=[103.46,108.54];
export type BeltDrive={x:number;z:number;turn:number;speed:number;top:number;motorStop?:boolean;idlerStop?:boolean};
export type BeltLoad={x:number;z:number;y:number;yaw:number;massGrams?:number;rotation?:{x:number;y:number;z:number;w:number}};
export type DropPhysics={
  blocked(load:BeltLoad,dx:number,dz:number):boolean;
  release(load:BeltLoad,vx:number,vz:number):void;
  step(loads:BeltLoad[],seconds:number):boolean;
};
export const carton={length:32,width:22,height:54};
export function insideBelt(x:number,z:number,turn:number){
  return Math.abs(x)+(turn%2?11:16)<=belt.stop+.001&&Math.abs(z)+(turn%2?16:11)<=belt.halfWidth+.001;
}

// The belt drives the bottom layer. Static friction transfers that motion to
// supported cartons. A sudden reversal can exceed the available traction.
const carriedSpeed=new WeakMap<BeltLoad,number>();
function passengers(base:BeltLoad,loads:BeltLoad[],held:number,taken:Set<BeltLoad>){
  const stack=[base];
  for(const lower of stack){
    const c=Math.cos(lower.yaw),s=Math.sin(lower.yaw);
    for(let i=0;i<loads.length;i++){
      const q=loads[i];
      if(i===held||q.rotation||taken.has(q)||Math.abs(q.y-lower.y-carton.height)>.01)continue;
      const x=q.x-lower.x,z=q.z-lower.z;
      if(Math.abs(x*c-z*s)>carton.length/2||Math.abs(x*s+z*c)>carton.width/2)continue;
      taken.add(q);stack.push(q);
    }
  }
  return stack;
}

// Advance the front carton first. If it meets the stop rail the belt slips
// underneath it, and the rest of the queue closes up without penetrating it.
export function convey(loads:BeltLoad[],drive:BeltDrive,seconds:number,held=-1,drops?:DropPhysics){
  if(!drive.speed||seconds<=0||!Number.isFinite(drive.speed*seconds))return false;
  const angle=drive.turn*Math.PI/2,c=Math.round(Math.cos(angle)),s=Math.round(Math.sin(angle));
  const sign=Math.sign(drive.speed);
  const open=(sign>0?drive.motorStop:drive.idlerStop)===false;
  const queue=loads.flatMap((load,i)=>{
    if(i===held||load.rotation||Math.abs(load.y-drive.top)>.01)return [];
    const x=load.x-drive.x,z=load.z-drive.z;
    const along=(x*c+z*s)*sign,across=z*c-x*s;
    const ca=Math.abs(Math.cos(load.yaw+angle)),sa=Math.abs(Math.sin(load.yaw+angle));
    const w=(carton.length*ca+carton.width*sa)/2,d=(carton.width*ca+carton.length*sa)/2;
    return Math.abs(along)<=belt.axis+.01&&Math.abs(across)+d<=belt.halfWidth+.01?
      [{load,along,across,w,d}]:[];
  }).sort((a,b)=>b.along-a.along);
  let moved=false;
  const stacked=loads.some(q=>!q.rotation&&q.y>=drive.top+carton.height-.01);
  const taken=new Set<BeltLoad>();
  for(const [i,q] of queue.entries()){
    const stack=stacked?passengers(q.load,loads,held,taken):[q.load];
    // Keep a partly overhanging carton on the web through a reversal. A
    // refitted bar must not push an already passing box backwards.
    const passing=open||q.along+q.w>belt.stop+.01;
    let end=passing?belt.axis:belt.stop-q.w;
    for(let j=0;j<i;j++){
      const front=queue[j];
      if(Math.abs(q.across-front.across)<q.d+front.d-.001)end=Math.min(end,front.along-front.w-q.w);
    }
    let step=Math.max(0,Math.min(Math.abs(drive.speed)*seconds,end-q.along));
    for(const box of stack){
      for(const obstacle of loads){
        if((box===q.load&&Math.abs(obstacle.y-drive.top)>.01)||obstacle===loads[held]||obstacle.rotation||stack.includes(obstacle)||Math.abs(obstacle.y-box.y)>=carton.height-.01)continue;
        const dx=obstacle.x-box.x,dz=obstacle.z-box.z;
        const distance=(dx*c+dz*s)*sign;
        const extent=(b:BeltLoad,offset:number)=>(Math.abs(Math.cos(b.yaw+angle+offset))*carton.length+
          Math.abs(Math.sin(b.yaw+angle+offset))*carton.width)/2;
        if(distance>0&&Math.abs(dz*c-dx*s)<extent(box,Math.PI/2)+extent(obstacle,Math.PI/2)-.01)
          step=Math.max(0,Math.min(step,distance-extent(box,0)-extent(obstacle,0)));
      }
    }
    // A pile at the outlet can back up the queue onto the belt.
    if(drops&&passing&&q.along+step+q.w>=belt.axis&&stack.some(b=>drops.blocked(b,step*c*sign,step*s*sign)))continue;
    if(step>0){
      q.load.x+=step*c*sign;q.load.z+=step*s*sign;q.along+=step;
      for(const b of stack.slice(1)){
        const target=sign*step/seconds;
        const previous=carriedSpeed.get(b)??target;
        // Integrate friction until the upper carton matches the new speed.
        // On reversal it can still travel forward before moving backwards.
        const accel=.55*9810;
        const ramp=Math.min(seconds,Math.abs(target-previous)/accel);
        const v=ramp<seconds?target:previous+Math.sign(target-previous)*accel*ramp;
        const zero=previous*v<0?Math.abs(previous)/accel:0;
        const coast=previous*zero/2;
        const travel=(previous+v)*ramp/2+v*(seconds-ramp);
        let blocked=false;
        for(const offset of [coast,travel-coast]){
          if(!offset)continue;
          let distance=Math.abs(offset);
          const direction=Math.sign(offset);
          const half=(load:BeltLoad,angleOffset:number)=>
            (Math.abs(Math.cos(load.yaw+angle+angleOffset))*carton.length+
             Math.abs(Math.sin(load.yaw+angle+angleOffset))*carton.width)/2;
          for(const o of loads){
            if(stack.includes(o)||o.rotation||o===loads[held]||Math.abs(o.y-b.y)>=carton.height-.01)continue;
            const dx=o.x-b.x,dz=o.z-b.z,ahead=(dx*c+dz*s)*direction;
            if(ahead>0&&Math.abs(dz*c-dx*s)<half(b,Math.PI/2)+half(o,Math.PI/2)-.01)
              distance=Math.min(distance,Math.max(0,ahead-half(b,0)-half(o,0)));
          }
          b.x+=distance*direction*c;b.z+=distance*direction*s;
          if(distance<Math.abs(offset)){blocked=true;break;}
        }
        carriedSpeed.set(b,blocked?0:v);
      }
      moved=true;
    }else for(const b of stack.slice(1))carriedSpeed.delete(b);
    if(drops&&passing&&q.along>=belt.axis-.001){
      for(const b of stack){
        const v=carriedSpeed.get(b)??drive.speed;
        drops.release(b,v*c,v*s);
        carriedSpeed.delete(b);
      }
      moved=true;
    }
  }
  return moved;
}
