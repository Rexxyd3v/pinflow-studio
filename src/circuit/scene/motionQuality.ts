// Adjust only live frames. Avoid reallocating the drawing buffer on individual
// slow frames (shader compilation, switching tabs, opening the inspector).
export function motionBudget(full:number,software:boolean) {
  let count=0,total=0,slow=0,level=0,hitches=0;
  const ratios=software?[.55,.5,.45]:[1.25,.93,.76];
  const busyRatios=software?ratios:[1.1,.84,.68];
  return (moving:boolean,ms:number,heavy=false)=>{
    if(!moving){
      count=total=slow=level=hitches=0;
      return full;
    }
    // Ignore the initial compile hitch. Sustained software-rendered frames
    // can all exceed 160 ms and must still trigger a lower moving resolution.
    hitches=ms>=160?hitches+1:0;
    if(hitches>=3)level=2;
    if(ms>0&&ms<160){
      total+=ms;
      if(++count>=(heavy?6:12)){
        const avg=total/count;
        slow=avg>(heavy?32:35)?slow+1:0;
        if(slow>=2&&level<2){level++;slow=0;}
        else if(avg<19&&level>0)level--;
        count=total=0;
      }
    }
    return Math.min(full,(heavy?busyRatios:ratios)[level]);
  };
}
