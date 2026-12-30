import {emptyBench,kindOf,lift,place,colors,stackPart,saucerCapacity,tankCapacity,worldPoint,type Layout,type Point} from './bench.ts';
import {tankWater,transfer,waterSpot,waterTargets,wetness} from './water.ts';
import type {PowerReading} from '../electronics/powerParts.ts';

export const isWaterPart=(kind:string)=>['waterPump','waterHose','waterTank'].includes(kind);
export const pumpOutlet={x:-13,z:0};
export const reserveMl=35; // Keep the intake openings submerged.

export function waterParts(l:Layout,kind:string){
  return Object.keys(l.parts).filter(id=>kindOf(id)===kind&&!l.parts[id].hidden);
}

export function availablePumps(l:Layout,hose:string){
  return waterParts(l,'waterPump').filter(pump=>!Object.entries(l.parts).some(([id,p])=>
    id!==hose&&!p.hidden&&p.pumpId===pump));
}

// A free end stays on the mat. The other ends are bound to component IDs,
// so the line follows moving parts without creating an electrical connection.
export function connectHose(l:Layout,id:string,pumpId?:string,outletId?:string):Layout|undefined {
  if(kindOf(id)!=='waterHose'||pumpId&&!availablePumps(l,id).includes(pumpId)||
    outletId&&!waterTargets(l).includes(outletId))return;
  const anchor=l.parts[id]??l.parts[pumpId||outletId||''];
  if(!anchor)return;
  const p:Point={x:anchor.x,z:anchor.z,turn:anchor.turn};
  if(pumpId)p.pumpId=pumpId;
  if(outletId)p.outletId=outletId;
  const next={...l,parts:{...l.parts,[id]:p}};
  if(pumpId&&outletId)return next;
  return freeSpace(next,id,p);
}

function freeSpace(l:Layout,id:string,p:Point){
  for(let r=0;r<=300;r+=20){
    for(let i=0;i<(r?16:1);i++){
      const a=i*Math.PI/8;
      const moved=place(l,id,{x:p.x+r*Math.cos(a),z:p.z+r*Math.sin(a)},p.turn??0,true);
      if(moved&&!moved.parts[id].deck)return moved;
    }
  }
}

export function seatPump(l:Layout,id:string,tank?:string){
  if(kindOf(id)!=='waterPump')return;
  if(!tank)return l.parts[id]?freeSpace(l,id,l.parts[id]):undefined;
  if(kindOf(tank)!=='waterTank'||!l.parts[tank])return;
  return stackPart(l,id,tank,l.parts[tank],l.parts[tank].turn??0);
}

export function waterDrop(l:Layout,id:string,hit:string){
  const kind=kindOf(id),target=kindOf(hit);
  if(kind==='waterPump'&&target==='waterTank')return seatPump(l,id,hit);
  if(kind!=='waterHose')return;
  const old=l.parts[id];
  if(target==='waterPump')return connectHose(l,id,hit,old?.outletId);
  if(!waterTargets(l).includes(hit))return;
  const pumps=availablePumps(l,id);
  return connectHose(l,id,old?.pumpId??(pumps.length===1?pumps[0]:undefined),hit);
}

export function hoseEndpoints(l:Layout,p:Point){
  const source=p.pumpId&&l.parts[p.pumpId],dest=p.outletId&&l.parts[p.outletId];
  const start=source?{...worldPoint(source,pumpOutlet),y:lift(p.pumpId!,source)+17}:undefined;
  const spot=dest&&waterSpot(p.outletId!,dest);
  let end;
  if(dest&&spot){
    const at=worldPoint(dest,spot);
    if(kindOf(p.outletId!)==='basil'){
      // Clip to the facing rim, leaving the stem and soil probe accessible.
      const from=start??p;
      const a=Math.atan2(from.z-at.z,from.x-at.x);
      at.x+=34*Math.cos(a);at.z+=34*Math.sin(a);
    }
    end={...at,y:lift(p.outletId!,dest)+spot.y};
  }
  return {start,end};
}

export function pumpState(l:Layout,id:string,reading?:PowerReading){
  const pump=l.parts[id],source=pump?.support;
  const hose=Object.keys(l.parts).find(k=>!l.parts[k].hidden&&l.parts[k].pumpId===id);
  const target=hose?l.parts[hose].outletId:undefined;
  const stop=(status:string)=>({status,hose,source,target,flow:0});
  if(!source||kindOf(source)!=='waterTank'||!l.parts[source]||l.parts[source].hidden)return stop('Place pump in a tank');
  if(tankWater(l.parts[source])<=reserveMl)return stop('Intake exposed · refill tank');
  if(target&&!waterTargets(l).includes(target))return stop('Choose an exposed outlet');
  if(!reading?.enabled||reading.issue)return stop(reading?.issue||'Power off');
  // Simulated free flow, no head or hose losses. Estimate 120 L/h at 5 V
  // and a linear increase up to 240 L/h at 12 V.
  const full=target&&(kindOf(target)==='waterTank'?tankWater(l.parts[target])>=tankCapacity:wetness(l,target)>=100);
  const filling=full&&kindOf(target)==='basil'&&(l.parts[target].saucerMl??0)<saucerCapacity;
  const status=!hose||target===source?'Recirculating in tank':!target?'Flowing onto mat':filling?'Filling saucer':full?'Overflowing':'Watering';
  return {status,hose,source,target,flow:120*(1+Math.max(0,Math.min(1,(reading.volts-5)/7)))};
}

export function advanceWater(l:Layout,readings:PowerReading[],seconds:number,carry:Map<string,number>,
  onSpill?:(id:string,ml:number)=>void){
  let next=l;
  const active=new Set<string>();
  for(const r of readings){
    if(r.kind!=='waterPump')continue;
    const {source,target,flow,hose}=pumpState(next,r.key,r);
    // An uncovered pump outlet and a return hose circulate the same water.
    if(!flow||!source||!hose||target===source)continue;
    const key=[r.key,source,hose,target].join('/');
    active.add(key);
    const ml=(carry.get(key)??0)+flow*seconds/3.6;
    carry.set(key,ml%1);
    const dose=Math.min(Math.floor(ml),tankWater(next.parts[source])-reserveMl);
    if(dose<=0)continue;
    const result=transfer(next,source,target,dose,tankWater(next.parts[source]));
    if(!result)continue;
    if(result.spill)onSpill?.(target??hose,result.spill);
    next=result.next;
  }
  for(const key of carry.keys())if(!active.has(key))carry.delete(key);
  return next;
}

export function irrigationExample():Layout{
  const l=emptyBench();
  l.flat=true;
  l.parts.waterTank={x:-69,z:-35,waterMl:335};
  l.parts.basil={x:72,z:-35,soilMoisture:15};
  l.parts.buck={x:15,z:67,turn:0,setpoint:5};
  l.parts.batteryPair={x:147,z:67,turn:1,cells:2};
  l.wires=[
    ['PAIR +','BUCK IN+',colors.Red],['PAIR −','BUCK IN−',colors.Black],
    ['BUCK OUT+','PUMP +',colors.Red],['BUCK OUT−','PUMP −',colors.Black]
  ].map(([a,b,color])=>({a,b,color}));
  l.wires[2].bends=[{x:-62,z:69.54}];
  l.wires[3].bends=[{x:-52,z:64.46}];
  const seated=seatPump(l,'waterPump','waterTank')!;
  return connectHose(seated,'waterHose','waterPump','basil')!;
}
