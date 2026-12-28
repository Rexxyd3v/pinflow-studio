import * as T from 'three';
import type {SensorKind} from '../../electronics/sensors.ts';
import type {EspReading} from '../../boards/esp/espCircuit.ts';

// GLB exporters suffix duplicate names in the same file, e.g. the Nano's
// "Power lamp.001". Keep unrelated material names untouched.
export const lampName=(name:string)=>name.replace(/( lamp)\.\d+$/,'$1');

export const lampColors:Record<string,number>={
  'Power lamp':0xff2108,'D0 lamp':0x235eff,'D13 lamp':0xff9412,
  'TX lamp':0xff9412,'RX lamp':0xff9412,'Flash lamp':0xfff5d6,'IO2 lamp':0x1672ff,
  'Camera status lamp':0xff1306,'Backpack lamp':0xff1b0b,
  'Blue indicator':0x126aff,'Driver LED':0xff0701,
  'Relay power lens':0x23ff35,'Relay signal lens':0xff1905,
  'Meter IN lens':0xff3623,'Meter OUT lens':0xff3623,
  SensorPower:0xff2512,SensorSignal:0x34ff31
};

export function indicatorColor(name:string,part:string){
  if(name==='Power lamp'&&part==='nano')return 0x53ff36;
  if(name==='SensorPower'&&part==='motionImu')return 0x42ff32;
  if(name==='SensorSignal'&&part==='hallSwitch')return 0xff1806;
  return lampColors[name];
}

export function carrierLamp(name:string,r:EspReading,tx:boolean,rx:boolean){
  switch(name){
    case 'Power lamp':return r.kind==='wroomU'?r.aux:r.power;
    case 'TX lamp':return r.enabled&&tx;
    case 'RX lamp':return r.enabled&&rx;
    case 'D0 lamp':case 'D13 lamp':case 'Camera status lamp':return r.aux;
    case 'Flash lamp':case 'IO2 lamp':return r.io2;
    default:return false;
  }
}

export type ModuleReading={key:string;kind:SensorKind;enabled:boolean;volts:number;outputs:{name:string;volts:number}[]};
export function statusLevels(r:ModuleReading,run:boolean){
  if(!run||!r.enabled)return {power:0,signal:0};
  const output=r.outputs.find(o=>o.name==='DO'||o.name==='OUT'||o.name==='S');
  // On sinking comparators the LED sees the voltage between VCC and OUT.
  // Use the actual node voltage, including external loads and shorts.
  const high=r.kind==='flame'||r.kind==='soundMic';
  const voltage=output?(high?output.volts:r.volts-output.volts):0;
  const brightness=(v:number,knee:number)=>Math.sqrt(T.MathUtils.clamp((v-knee)/(5-knee),0,1));
  return {power:brightness(r.volts,1.85),signal:brightness(voltage,2.08)};
}

// Both indicators face away from the component side of their board. Coordinates
// are millimetres in the part group, independent of the imported GLB scale.
export function reverseLamp(part:'espCam'|'lcd'){
  const lamp=new T.Group();
  lamp.name='Rear indicator';
  const name=part==='lcd'?'Backpack lamp':'Camera status lamp';
  const pad=new T.Mesh(new T.BoxGeometry(2.8,.38,1.27),
    new T.MeshStandardMaterial({color:0xc8c9cb,metalness:.46,roughness:.28}));
  const lens=new T.Mesh(new T.BoxGeometry(1.59,.64,1.2),
    new T.MeshStandardMaterial({name,color:0xe7d4be,roughness:.27}));
  lens.position.y=-.26;
  lamp.add(pad,lens);
  if(part==='lcd')lamp.position.set(-23.29,5.58,-6.8);
  else lamp.position.set(1.62,8.76,-13.91);
  return lamp;
}
