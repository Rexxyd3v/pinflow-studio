import type {Charge} from './powerParts.ts';
import {byId,worldPoint,type Layout,type Wire} from '../circuit/bench.ts';

// Educational model parameters. Time in seconds, current in mA, temperature in °C.
export function thermalStep(old:number,watts:number,kPerW:number,tau:number,dt:number){
  return old+(25+Math.max(0,watts)*kPerW-old)*(-Math.expm1(-dt/tau));
}
export function spread(id:string,step=0){
  let seed=2166136261;
  for(const c of id)seed=Math.imul(seed^c.charCodeAt(0),16777619);
  seed=Math.imul(seed^step,0x45d9f3b);
  seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
  return ((seed^(seed>>>16))>>>0)/2147483648-1;
}
export function jumperOhms(layout:Layout,w:Wire){
  const points=[w.a,w.b].map(id=>{
    const s=byId.get(id);
    return s&&layout.parts[s.part]?worldPoint(layout.parts[s.part],s):undefined;
  });
  let mm=0;
  if(points[0]&&points[1]){
    let last=points[0];
    for(const p of [...w.bends??[],points[1]]){
      mm+=Math.hypot(p.x-last.x,p.z-last.z);
      last=p;
    }
  }
  // Thin copper jumper plus two connector contacts and any breadboard spring clips.
  return .024+.00021*(mm+32)+[w.a,w.b].filter(id=>id.startsWith('BB')).length*.025;
}
export function boardProtection(key:string,kind:string,usb:boolean,load:number,loss:number,
    currents:number[],old:Charge,next:Record<string,number>,dt:number){
  const limit=kind==='uno'||kind==='nano'?20:kind==='nodeWifi'?12:40;
  const damaged:number[]=[];
  currents.forEach((ma,n)=>{
    const id=key+':io'+n;
    // Accumulate stress only outside the output rating; allow brief peaks.
    const stress=Math.max(0,(ma/limit)**2-1);
    if(stress||old[id+':stress']){
      const value=next[id+':stress']=Math.max(0,(old[id+':stress']??0)+dt*(stress||-1));
      if(value>=12)next[id+':burned']=1;
    }
    if(old[id+':burned'])next[id+':burned']=1;
    if(next[id+':burned'])damaged.push(n);
  });
  const fuse=key+':fuse',reg=key+':regTemp';
  const heat=next[fuse]=thermalStep(old[fuse]??25,usb?(load/500)**2:0,60,8,dt);
  const temperature=next[reg]=thermalStep(old[reg]??25,loss,78,18,dt);
  const tripped=next[key+':trip']=Number(heat>95||!!old[key+':trip']&&heat>45);
  const shutdown=next[key+':hot']=Number(temperature>=135||!!old[key+':hot']&&temperature>95);
  const issue=tripped?'USB fuse tripped':shutdown?'Regulator thermal shutdown':
    damaged.length?'Failed GPIO '+damaged.join(', '):usb&&load>500?'USB overload':'';
  return {key,issue,damaged,temperature,loss,load:usb?load:0,tripped,shutdown};
}

// RC capacitor ripple for the periodic steady state. Keep transients in the
// nodal solver and sample the ripple at the current simulation clock.
export function pwmRipple(v:number,duty:number,hz:number,tau:number,time:number){
  if(!(tau>0&&hz>0&&duty>0&&duty<1))return {pp:0,offset:0};
  const a=Math.exp(-duty/(tau*hz)),b=Math.exp(-(1-duty)/(tau*hz));
  const high=v*(1-a)/Math.max(1e-15,1-a*b),low=b*high;
  const phase=(time*hz)%1;
  const value=phase<duty?v+(low-v)*Math.exp(-phase/(tau*hz)):high*Math.exp(-(phase-duty)/(tau*hz));
  return {pp:high-low,offset:value-v*duty};
}

export function contactClosed(target:boolean,elapsedMs:number){
  return elapsedMs<1||elapsedMs>=2&&elapsedMs<4||elapsedMs>=6?target:!target;
}

