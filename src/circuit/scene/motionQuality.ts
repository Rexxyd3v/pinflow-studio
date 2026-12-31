export type RenderQuality='auto'|'performance'|'high';
export function renderRatio(mode:RenderQuality,full:number,adaptive:number){
  if(mode==='high')return full;
  if(mode==='performance')return Math.min(.8,full*.75,adaptive);
  return adaptive;
}

// Consume elapsed time once. Small physics steps keep collisions independent
// of redraw frequency. A suspended window must not replay minutes of motion.
export function advanceMechanics(interval:number,rate:number,step:(ms:number,paint:boolean)=>void){
  if(!Number.isFinite(interval)||!Number.isFinite(rate)||rate<0)return;
  const elapsed=Math.min(250,Math.max(0,interval))*Math.min(16,rate);
  const count=Math.max(1,Math.ceil(elapsed/20));
  for(let i=0;i<count;i++)step(elapsed/count,i===count-1);
}

export function frameMeter(){
  const times:number[]=[];
  return {
    record(now:number){
      while(times.length && times[0]<now-1000)times.shift();
      times.push(now);
    },
    fps(now:number){
      if(times.length<2 || now-times.at(-1)!>500)return 0;
      return Math.round(1000*(times.length-1)/Math.max(1,times.at(-1)!-times[0]));
    },
  };
}

// Adjust only live frames. Avoid reallocating the drawing buffer on individual
// slow frames (shader compilation, switching tabs, opening the inspector).
export function motionBudget(full:number,software:boolean) {
  let count=0,total=0,slow=0,level=0,hitches=0,fast=0;
  const ratios=software?[.55,.5,.45]:[1.25,.93,.76];
  const busyRatios=software?ratios:[1.1,.84,.68];
  return (moving:boolean,ms:number,heavy=false)=>{
    if(!moving){
      count=total=slow=level=hitches=fast=0;
      return full;
    }
    // Ignore the initial compile hitch. Sustained software-rendered frames
    // can all exceed 160 ms and must still trigger a lower moving resolution.
    hitches=ms>=160?hitches+1:0;
    if(hitches>=3){level=2;count=total=fast=slow=0;}
    if(ms>0&&ms<160){
      total+=ms;
      if(++count>=(heavy?6:12)){
        const avg=total/count;
        slow=avg>(heavy?32:35)?slow+1:0;
        if(slow>=2&&level<2){level++;slow=0;}
        fast=avg<19?fast+1:0;
        if(fast>=2&&level>0){level--;fast=0;}
        count=total=0;
      }
    }
    return Math.min(full,(heavy?busyRatios:ratios)[level]);
  };
}
