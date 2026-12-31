import {solderLinks} from '../circuit/perfboard.ts';
import {byId,getSockets,kindOf,pin,type Layout,type Point} from '../circuit/bench.ts';
export const ambient=25;
// User-defined state of health. Aged cells lose capacity and have higher ESR.
export const usableCapacity=(p:Pick<Point,'capacityMah'|'healthPercent'>)=>(p.capacityMah??2500)*(p.healthPercent??100)/100;
export function cellResistance(p:Point,soc:number){
  return (.05+.09*Math.max(0,1-soc/.6)**2)*100/(p.healthPercent??100);
}
export function initialCapacity(p:Point){return usableCapacity(p)*(p.chargePercent??60)/100;}
export function cellVoltage(soc:number){
  const curve=[[0,3],[.1,3.35],[.3,3.55],[.6,3.7],[.8,3.9],[1,4.2]];
  const fraction=Math.min(1,Math.max(0,soc));
  for(let i=1;i<curve.length;i++){
    const [x,y]=curve[i],[a,b]=curve[i-1];
    if(fraction<=x)return b+(y-b)*(fraction-a)/(x-a);
  }
  return 4.2;
}
export function motorThermal(old:number,amps:number,ohms:number,dt:number,room=ambient){
  // Representative small brushed motor. Not a manufacturer's thermal rating.
  return room+(old-room)*Math.exp(-dt/35)+amps*amps*ohms*24*(-Math.expm1(-dt/35));
}
export function outputRating(kind:string){return kind==='unoWifi'?8:kind==='uno'||kind==='mega'||kind==='nano'?20:40;}
export function pinLoads(currents:number[],kind:string){
  const source=currents.filter(i=>i>0).reduce((s,i)=>s+i,0);
  const sink=-currents.filter(i=>i<0).reduce((s,i)=>s+i,0);
  const limit=outputRating(kind);
  // AVR's chip-wide current budget, with per-port grouping checked separately.
  return {source,sink,total:source+sink,limit,overload:currents.some(i=>Math.abs(i)>limit+1e-4)||
    ((kind==='uno'||kind==='mega'||kind==='nano')&&source+sink>200)};
}
// Use the DC mean only on a PWM net feeding a real RC network. Lamp and motor
// paths keep their existing peak-current and duty-based load calculations.
export function filteredPwm(layout:Layout,channels:Map<string,number>){
  getSockets(layout);
  const graph=new Map<string,Set<string>>();
  const edge=(a:string,b:string)=>{
    if(!graph.has(a))graph.set(a,new Set());if(!graph.has(b))graph.set(b,new Set());
    graph.get(a)!.add(b);graph.get(b)!.add(a);
  };
  solderLinks(layout,edge);
  for(const w of layout.wires)edge(w.a,w.b);
  for(const [key,p] of Object.entries(layout.parts)){
    if(p.hidden)continue;
    if(kindOf(key)==='resistor'){
      const [a,b]=p.holes??[pin(key,'R1 A'),pin(key,'R1 B')];edge(a,b);
    }
  }
  for(const [key,p] of Object.entries(layout.parts))if(!p.hidden&&kindOf(key)==='capacitor')
    for(const id of p.holes??[pin(key,'CAP +'),pin(key,'CAP −')])if(!graph.has(id))graph.set(id,new Set());
  const strips=new Map<string,string[]>();
  for(const id of graph.keys()){
    const match=/^(BB[HF]?\d*) ([A-J])(\d+)$/.exec(id);
    if(match){const k=match[1]+(match[2]<'F'?'u':'l')+match[3];strips.set(k,[...(strips.get(k)??[]),id]);}
  }
  for(const ids of strips.values())for(const id of ids.slice(1))edge(ids[0],id);
  const caps=Object.entries(layout.parts).filter(([k,p])=>!p.hidden&&kindOf(k)==='capacitor')
    .flatMap(([key,p])=>p.holes??[pin(key,'CAP +'),pin(key,'CAP −')]);
  const blocked=(id:string)=>/GND|(?:^| )(?:(?:3V3)|(?:5V)|VIN)$/.test(id);
  const result=new Map<string,number>();
  for(const [id,duty] of channels){
    if(!Number.isFinite(duty))continue;
    const seen=new Set([id]);
    for(const next of seen)if(!blocked(next))for(const to of graph.get(next)??[])if(!blocked(to))seen.add(to);
    if(caps.some(c=>seen.has(c)))result.set(id,Math.min(1,Math.max(0,duty)));
  }
  return result;
}

