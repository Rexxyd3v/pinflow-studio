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

// Advance the front carton first. If it meets the stop rail the belt slips
// underneath it, and the rest of the queue closes up without penetrating it.
export function convey(loads:BeltLoad[],drive:BeltDrive,seconds:number,held=-1,drops?:DropPhysics){
  if(!drive.speed||seconds<=0)return false;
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
  for(const [i,q] of queue.entries()){
    // Keep a partly overhanging carton on the web through a reversal. A
    // refitted bar must not push an already passing box backwards.
    const passing=open||q.along+q.w>belt.stop+.01;
    let end=passing?belt.axis:belt.stop-q.w;
    for(let j=0;j<i;j++){
      const front=queue[j];
      if(Math.abs(q.across-front.across)<q.d+front.d-.001)end=Math.min(end,front.along-front.w-q.w);
    }
    const step=Math.min(Math.abs(drive.speed)*seconds,end-q.along);
    // A pile at the outlet can back up the queue onto the belt.
    if(drops&&passing&&q.along+step+q.w>=belt.axis&&drops.blocked(q.load,step*c*sign,step*s*sign))continue;
    if(step>0){
      q.load.x+=step*c*sign;q.load.z+=step*s*sign;q.along+=step;
      moved=true;
    }
    if(drops&&passing&&q.along>=belt.axis-.001){
      drops.release(q.load,drive.speed*c,drive.speed*s);
      moved=true;
    }
  }
  return moved;
}
