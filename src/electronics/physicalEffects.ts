import {outputRating} from './electronics.ts';
import type {Charge} from './powerParts.ts';
import {byId,getSockets,type Layout,type Wire} from '../circuit/bench.ts';
import {flatRouter,jumperPath,jumperCurve,wireEnd} from '../circuit/flatWires.ts';
import {perfKind} from '../circuit/perfboard.ts';

// Educational model parameters. Time in seconds, current in mA, temperature in °C.
export function thermalStep(old:number,watts:number,kPerW:number,tau:number,dt:number,ambient=25){
  return old+(ambient+Math.max(0,watts)*kPerW-old)*(-Math.expm1(-dt/tau));
}
export function spread(id:string,step=0){
  let seed=2166136261;
  for(const c of id)seed=Math.imul(seed^c.charCodeAt(0),16777619);
  seed=Math.imul(seed^step,0x45d9f3b);
  seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
  return ((seed^(seed>>>16))>>>0)/2147483648-1;
}
// Estimated contact resistances in ohms. Retain the existing DuPont
// contact and spring-clip assumptions. Solid wire has no crimp at a bare end.
function contact(layout:Layout,w:Wire,id:string){
  const end=wireEnd(layout,w,id);
  const board=byId.get(id)?.part;
  const clip=id.startsWith('BB') ? .025 : board&&perfKind(board) ? .002 : 0;
  return (end?.bare ? .003 : .012)+clip;
}

// The solver can run many passes per frame. Invalidate only when the
// route, connector configuration or a physical obstacle actually changes.
const losses=new WeakMap<Wire[],{geometry:string;values:number[];copper:number[]}>();
function wireThermalKey(w:Wire){
  const pair=w.a<w.b?[w.a,w.b]:[w.b,w.a];
  return '$wire:'+JSON.stringify([...pair,!!w.solid])+':temp';
}
function copperArea(w:Wire){return w.solid ? .326 : .082;}
const copperScale=(temperature:number)=>1+.00393*(temperature-25);

// Per metre of insulated wire in still air. Approximate heat loss through
// a 1.5 mm jacket. Length cancels in the distributed heat balance.
export function wireTemperature(w:Wire,ma:number,old:Charge,next:Record<string,number>,dt:number,ambient=25){
  const key=wireThermalKey(w),temp=old[key]??ambient;
  const area=copperArea(w);
  const wattsPerMetre=(ma/1000)**2*.0172*copperScale(temp)/area;
  const kPerW=1/(10*Math.PI*.0015);
  const tau=3.45*area*kPerW;
  return next[key]=thermalStep(temp,wattsPerMetre,kPerW,tau,dt,ambient);
}
export function routedOhms(layout:Layout,charge?:Charge){
  const geometry=JSON.stringify([layout.flat,layout.wires.map(w=>[w.a,w.b,w.flat,w.solid,w.bends]),
    Object.entries(layout.parts).filter(([,p])=>!p.hidden).map(([key,p])=>
      [key,p.x,p.z,p.turn,p.rise,p.deck,p.flipped,p.upright,p.holes,p.wheel,p.rearWheel,p.reader])]);
  // Contact resistance is separate and doesn't scale with conductor length.
  const adjusted=(values:number[],copper:number[])=>!charge?values:values.map((cold,i)=>
    cold+copper[i]*(copperScale(charge[wireThermalKey(layout.wires[i])]??25)-1));
  const cached=losses.get(layout.wires);
  if(cached?.geometry===geometry)return adjusted(cached.values,cached.copper);
  getSockets(layout);
  const route=flatRouter(layout);
  const copper:number[]=[];
  const values=layout.wires.map(w=>{
    const {points}=jumperPath(layout,w,route);
    const length=jumperCurve(points).getLength();
    // Approximate copper areas in mm² for solid hook-up and fine stranded wire.
    const ohms=.0172*length/(1000*copperArea(w));
    copper.push(ohms);
    return ohms+contact(layout,w,w.a)+contact(layout,w,w.b);
  });
  losses.set(layout.wires,{geometry,values,copper});
  return adjusted(values,copper);
}

export function jumperOhms(layout:Layout,w:Wire){
  const index=layout.wires.indexOf(w);
  if(index>=0)return routedOhms(layout)[index];
  const other=layout.wires.findIndex(other=>other.a===w.a&&other.b===w.b);
  const wires=[...layout.wires];
  const at=other>=0?other:wires.length;
  wires[at]=w;
  return routedOhms({...layout,wires})[at];
}
export function boardProtection(key:string,kind:string,usb:boolean,load:number,loss:number,
    currents:number[],old:Charge,next:Record<string,number>,dt:number,ambient=25){
  const limit=outputRating(kind);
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
  const heat=next[fuse]=thermalStep(old[fuse]??ambient,usb?(load/500)**2:0,60,8,dt,ambient);
  const temperature=next[reg]=thermalStep(old[reg]??ambient,loss,78,18,dt,ambient);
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

