import {isBareSensor,sensors} from '../electronics/sensors.ts';
import {isTransistor,transistorMap,transistorTypes} from '../electronics/transistors.ts';
import {diodeProfiles,resistorPackage} from '../electronics/componentValues.ts';
import type {Point} from './bench.ts';

// Ends of the straight leads in the model, followed by the factory bend's
// target on the mat. Coordinates are local millimetres in netlist pin order.
type Pin=[x:number,z:number,depth:number,endX:number,endZ:number];
const pair=(pitch:number,depth:number,span:number,short=depth):Pin[]=>[
  [-pitch,0,depth,-span,0],[pitch,0,short,span,0]
];
const buzzer={seated:8.12,top:9.5,radius:.30,pins:pair(3.81,5.8,8.9,4.6)};
const sensorLeads=(top:number,four=false)=>({seated:8.12,top,radius:.235,pins:(four?
  [[-3.81,0,4.4,-10,0],[-1.27,0,4.4,-3,-7],[1.27,0,4.4,3,7],[3.81,0,4.4,10,0]]:
  [[-2.54,0,4.4,-8,0],[0,0,4.4,0,6],[2.54,0,4.4,8,0]]) as Pin[]});
export const leadTypes={
  dallas:sensorLeads(9.1),infrared:sensorLeads(11),dhtWhite:sensorLeads(27,true),
  ...transistorMap(s=>({seated:8.12,top:s.package==='TO-220'?19.7:9.1,radius:s.package==='TO-220'?.33:.235,
    pins:[[-2.54,0,4.4,-8,0],[0,0,4.4,0,6],[2.54,0,4.4,8,0]] as Pin[]})),
  resistor:{seated:11,top:1.2,radius:.275,pins:pair(6.35,6.3,10.5)},
  led:{seated:13,top:8.46,radius:.255,pins:pair(1.27,10.8,7,9.1)},
  rgb:{seated:12.3,top:8.37,radius:.22,pins:[
    [-3.81,0,6.13,-9.55,2.25],[-1.27,0,7.5,-6.35,-2.25],
    [1.27,0,6.13,6.35,-2.25],[3.81,0,6.13,9.55,2.25]
  ] as Pin[]},
  capacitor:{seated:8.12,top:11.54,radius:.285,pins:pair(1.27,4.84,6.6)},
  diode:{seated:8.12,top:5.35,radius:.58,pins:pair(7.62,4.3,10.8)},
  ldr:{seated:8.12,top:15.77,radius:.28,pins:pair(1.27,4.59,5.7)},
  activeBuzzer:buzzer,passiveBuzzer:{...buzzer,top:8.5},
  trimmer:{seated:8.12,top:11,radius:.3,pins:[
    [-2.54,0,6.41,-8,0],[0,-2.54,6.41,0,-8],[2.54,0,6.41,8,0]
  ] as Pin[]},
  button:{seated:9,top:5.8,radius:.21,pins:[
    [-2.54,5.08,2.67,-2.54,6.75],[-2.54,-5.08,2.67,-2.54,-6.75],
    [2.54,5.08,2.67,2.54,6.75],[2.54,-5.08,2.67,2.54,-6.75]
  ] as Pin[]},
};
export type LeadPart=keyof typeof leadTypes;
export const hasLeads=(kind:string):kind is LeadPart=>Object.hasOwn(leadTypes,kind);

export function leadShape(kind:LeadPart,p:Pick<Point,'leadBends'|'resistorWatts'|'diode'>,wired=false) {
  const spec=leadTypes[kind];
  const pkg=isTransistor(kind)?transistorTypes[kind].package:undefined;
  const signal=kind==='diode'&&p.diode==='1N4148';
  const smallDiode=kind==='diode'&&diodeProfiles[p.diode??'1N5822'].amps===1;
  const body=kind==='resistor'?resistorPackage(p.resistorWatts):undefined;
  const radius=body?body.lead/2:signal?.25:smallDiode?.41:spec.radius;
  const top=body?body.diameter/2+.02:signal?2.5:smallDiode?3.01:spec.top;
  const shoulder=Math.max(...spec.pins.map(pin=>pin[2]));
  const bendRadius=Math.max(.48,1.55*radius);
  const pins=spec.pins.map(([x,z,depth,tx,tz],i)=>{
    const angle=(p.leadBends?.[i]??90)*Math.PI/180;
    const span=Math.hypot(tx-x,tz-z),dx=(tx-x)/span,dz=(tz-z)/span;
    // Exchange straight length for arc length, so bending never stretches the lead.
    const tail=span-bendRadius+bendRadius*(Math.PI/2-angle);
    const reach=bendRadius*(1-Math.cos(angle))+tail*Math.sin(angle);
    const drop=bendRadius*Math.sin(angle)+tail*Math.cos(angle);
    const tip={x:x+dx*reach,y:-shoulder-drop,z:z+dz*reach};
    return {x,z,depth,dx,dz,angle,tip};
  });
  const height=(wired?.9:radius)-Math.min(...pins.map(pin=>pin.tip.y));
  const halfWidth=isBareSensor(kind)?sensors[kind].width/2:pkg==='TO-220'?5.14:pkg==='TO-18'?2.97:pkg?2.47:body?body.length/2:kind==='diode'?(signal?2:smallDiode?2.57:4.75):
    kind==='led'?2.52:kind==='rgb'?2.86:kind==='ldr'?2.56:kind==='button'?3.04:
    kind==='trimmer'?4.77:kind==='capacitor'?3.2:6;
  const halfDepth=isBareSensor(kind)?sensors[kind].length/2:pkg==='TO-220'?2.32:pkg==='TO-92'?2.22:body?body.diameter/2:kind==='diode'?(signal?.92:smallDiode?1.39:2.57):
    kind==='button'?3.09:halfWidth;
  return {pins,height,radius,shoulder,bendRadius,top:height+top,halfWidth,halfDepth};
}
