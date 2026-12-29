import {cellAxis,sensorValues} from '../electronics/sensors.ts';
import type {Layout} from './bench.ts';

// All distances in mm. The cable end is clamped to the base, the opposite end
// carries the pan. Only the aluminium beam connects the two discs.
export const scaleKit={
  radius:60, acrylic:3, feet:3.5, baseHeight:10,
  cell:{x:0,z:-cellAxis}, amplifier:{x:-25,z:27,turn:2},
  panSeat:5, screws:[21,34], footRadius:52,
};
export type ScalePlate='scaleBase'|'scalePan';
export const isScalePlate=(kind:string):kind is ScalePlate=>kind==='scaleBase'||kind==='scalePan';

export const boxMass=(layout:Layout,key:string)=>layout.parts[key]?.massGrams??layout.physics?.payload??25;

// Only loads supported by the weighing pan reach the sensing end of the beam.
export function panLoad(layout:Layout,cell:string){
  let grams=0;
  for(const [key,p] of Object.entries(layout.parts)){
    if(p.hidden||key.replace(/\d+$/,'')!=='parcel')continue;
    const seen=new Set<string>([key]);
    let parent=p.support,pan=false;
    while(parent&&!seen.has(parent)){
      seen.add(parent);
      if(parent===cell){if(pan)grams+=boxMass(layout,key);break;}
      if(parent.replace(/\d+$/,'')==='scalePan')pan=true;
      parent=layout.parts[parent]?.support;
    }
  }
  return grams;
}

export function cellValues(layout:Layout,cell:string){
  const values=sensorValues('loadCell',layout.parts[cell]);
  return [values[0]+panLoad(layout,cell),values[1]];
}
