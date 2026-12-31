import {bottleCapacity,saucerCapacity,tankCapacity,tankFloor,kindOf,type Layout,type Point} from './bench.ts';
import {probeParts,sensorValues,soilMoisture,soilHeight} from '../electronics/sensors.ts';

export function waterLeft(p:Point){return p.waterMl??200}

export function tankWater(p:Point){return p.waterMl??320}
export function waterLine(p:Point){return tankFloor+tankWater(p)*47/tankCapacity}

export function waterTargets(layout:Layout){
  return Object.keys(layout.parts).filter(id=>{
    const p=layout.parts[id],k=kindOf(id);
    return !p.hidden&&(k==='basil'||k==='waterTank'||k==='rainPlate'||(k==='soilProbe'&&!p.soilSeat));
  });
}

// Projection in the target's local coordinates, also used by the pour animation.
export function waterSpot(id:string,p:Point){
  const k=kindOf(id);
  if(k==='waterTank')return {x:-36,y:waterLine(p)+.4,z:8,w:57,d:39};
  if(k==='basil')return {x:0,y:soilHeight+1,z:0,w:45,d:45};
  if(k!=='rainPlate'&&k!=='soilProbe')return;
  const {x,z}=probeParts(k,p);
  return k==='rainPlate'?{x,z:z+20.5,y:2.65,w:27,d:20}:{x,z:z+37,y:2.6,w:11,d:26};
}

export function wetness(layout:Layout,id:string){
  const p=layout.parts[id],k=kindOf(id);
  if(k==='waterTank')return Math.round(tankWater(p)*100/tankCapacity);
  if(k==='basil')return soilMoisture(p);
  if(k==='rainPlate'||k==='soilProbe')return sensorValues(k,p,layout.physics?.room)[0];
  return 0;
}

// The target can retain only its capacity. Excess water leaves the source
// as runoff, even when the sensor reading is already at 100%.
const capacity={basil:100,rainPlate:10,soilProbe:20};
export function pourWater(layout:Layout,source:string,target:string,dose:number){
  const bottle=layout.parts[source];
  if(!bottle||bottle.hidden||kindOf(source)!=='waterBottle'||!Number.isInteger(dose)||dose<1||
    dose>bottleCapacity||target!=='mat'&&!waterTargets(layout).includes(target))return;
  return transfer(layout,source,target==='mat'?undefined:target,Math.min(waterLeft(bottle),dose),waterLeft(bottle));
}

export function transfer(layout:Layout,source:string,target:string|undefined,dose:number,available:number){
  if(!layout.parts[source]||!Number.isFinite(available)||!Number.isInteger(dose)||dose<=0||source===target||available<=0)return;
  // Return flow into the same reservoir leaves both volume and spill unchanged.
  const ml=Math.min(available,dose);
  const parts={...layout.parts,[source]:{...layout.parts[source],waterMl:available-ml}};
  const next={...layout,parts};
  if(target===undefined)return {next,ml,level:0,spill:ml};
  if(!waterTargets(layout).includes(target))return;
  const dest=layout.parts[target],kind=kindOf(target) as keyof typeof capacity|'waterTank';
  const wet=wetness(layout,target);
  const room=kind==='waterTank'?tankCapacity-tankWater(dest):Math.ceil((100-wet)*capacity[kind]/100);
  const retained=Math.min(ml,Math.max(0,room));
  // Saturated soil drains into the saucer before any water reaches the mat.
  const drained=kind==='basil'?Math.min(ml-retained,Math.max(0,saucerCapacity-(dest.saucerMl??0))):0;
  if(!retained&&!drained)return {next,ml,level:100,spill:ml};
  const level=kind==='waterTank'?Math.round((tankWater(dest)+retained)*100/tankCapacity):
    Math.min(100,Math.round(wet+100*retained/capacity[kind]));
  const patch=kind==='waterTank'?{waterMl:tankWater(dest)+retained}:kind==='basil'?{soilMoisture:level}:kind==='rainPlate'?{waterFilm:level}:
    {sense:[level,sensorValues('soilProbe',dest)[1]]};
  parts[target]={...dest,...patch};
  if(drained)parts[target].saucerMl=(dest.saucerMl??0)+drained;
  return {next,ml,level,spill:ml-retained-drained};
}

export function wipePlates(layout:Layout){
  const parts={...layout.parts};
  for(const id of Object.keys(parts))if(parts[id].waterFilm!==undefined){
    parts[id]={...parts[id]};delete parts[id].waterFilm;
  }
  return {...layout,parts};
}
