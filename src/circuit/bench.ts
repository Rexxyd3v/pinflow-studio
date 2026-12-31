import {transformSelection} from './selection.ts';
import {scaleKit,type ScalePlate} from './scaleKit.ts';
import {moduleSizes,boostPins,boostSpec,bridgeTerminals,moduleContacts,tbPattern,tftPins,isControllerModule,type ControllerModule} from './controllerModules.ts';
import {headerSeats,onHeaders,type FemaleRow} from './headerSeats.ts';
import {isStrip,stripPin,stripPattern,stripX,stripBase,stripTop,type StripKind} from './pinStrip.ts';
import {keypadGeometry, keypadLines, keypadSocket} from '../electronics/keypad.ts';
import {validRouter,type RouterSettings} from '../preview/radio/router.ts';
import {a4988Id,a4988Rows} from '../electronics/a4988.ts';
import {cellLead,hxHeader,tcrtSpec,isBareSensor,isSensor,isProbeKit,probeParts,soilHeight,sensors,sensorKinds,sideHeader,sensorMap,validSensor,type SensorKind,type SensorOptions} from '../electronics/sensors.ts';
import {isTransistor,transistorKinds,transistorTypes,transistorMap,validTransistorSettings,type TransistorKind,type TransistorSettings} from '../electronics/transistors.ts';
import {hasLeads,leadShape,leadTypes,type LeadPart} from './freeLeads.ts';
import {isLogic,logicId,logicKinds,logicChips,logicMap,logicPattern,type LogicKind} from '../electronics/logicIC.ts';
import {perfSpecs,perfKind,perfSizes,perfKinds,perfHoles,validSolder,type Joint,type PerfKind} from './perfboard.ts';
import {armConnector,armKeys,jointIndex,mountedServos,pedestal} from '../robotics/armMount.ts';
import {belt,beltSeats,insideBelt} from '../robotics/conveyor.ts';
import {validTrack,fitsTrack,type TrackDesign} from '../robotics/trackDesign.ts';
import {insideMat,matOptions,type MatSize} from './mat.ts';
import {headerBoards,headerPins,espFlipHeight,isCarrier,validSettings,type EspSettings,type HeaderKind} from '../boards/esp/espPins.ts';
import {capacitorRatings,diodeProfiles,type Diode,ledProfiles,resistanceBands,type LedColor,
  resistorPackage,resistorPackages,type ResistorWatts} from '../electronics/componentValues.ts';

import {validRoom,night,type Room} from './room.ts';
export const bottleCapacity=250;
export const tankCapacity=400;
// Annulus between the tapered pot and the saucer wall, y = 5–13 mm.
export const saucerCapacity=13;
export const tankFloor=3;
export type Part = 'armBase' | 'conveyor' | 'waterPump' | 'waterTank' | 'waterHose' | 'waterBottle' | 'basil' | ScalePlate | ControllerModule | StripKind | SensorKind | TransistorKind | 'stepStick' | LogicKind | 'oled' | 'oledSpi' | PerfKind | 'irRemote' | 'keypad' | 'router' | 'parcel' | 'camMb' | 'ovLens' | 'dfPlayer' | 'sdModule' | 'microSd' | 'speaker' | HeaderKind | typeof carParts[number] | 'ttMotor' | 'wheel' | 'driver' | 'capacitor' | 'diode' | 'ldr' | 'battery' | 'batteryPair' | 'batteryTriple' | 'batteryQuad' | 'buck' | 'relay' | 'trimmer' | 'activeBuzzer' | 'passiveBuzzer' | 'button' | 'rgb' | 'sonar' | 'servo' | 'lcd' | 'halfboard' | 'fullboard' | 'breadboard' | 'mega' | 'unoWifi' | 'uno' | 'led' | 'resistor';
export type CablePoint={x:number;z:number};
export type CableEnd=CablePoint & {turn?:number};
export type Point = SensorOptions & TransistorSettings & EspSettings & { cableEnd?:CableEnd; cableBends?:CablePoint[]; pumpId?:string; outletId?:string; waterMl?:number; saucerMl?:number; massGrams?:number; armJoint?:number; x: number; z: number; pinCount?:number; regulator?:boolean; enableA?:boolean; enableB?:boolean; router?:RouterSettings; solder?:Joint[]; support?:string; rise?:number; upright?:boolean; tilt?:number; host?:string; cardId?:string; pickup?:{board:string;pin:2|3}; usbDrive?:string; usbInserted?:boolean; reader?:string; deck?:string; clips?:string[]; group?:string; hidden?: boolean; ledColor?:LedColor; resistance?:number; resistorWatts?:ResistorWatts; leadBends?:number[]; speakerOhms?:4|8|16; wiper?:number; lcdAddress?:number; loadPercent?:number; motorStop?:boolean; idlerStop?:boolean; wheel?:string; rearWheel?:string; healthPercent?:number; leakPercent?:number; capacityMah?:number; chargePercent?:number; uf?:number; rating?:number; diode?:Diode; coil?:5|12; lux?:number; cells?:number; setpoint?:number; showInput?:boolean; activeLow?:boolean; turn?: number; flipped?:boolean; holes?: string[] };
export type Wire = { a: string; b: string; color: string; solid?:boolean; bends?: Pick<Point,"x"|"z">[]; flat?:boolean };
export type Environment={room?:Room;losses?:boolean;variation?:boolean;bounce?:boolean;sonar?:boolean;lineTrack?:boolean;trackDesign?:TrackDesign;light?:number;grip?:number;payload?:number;traction?:number};
export type Layout = { matSize?:MatSize; physics?:Environment; arm?:boolean; parts: Record<string, Point>; wires: Wire[]; flat?:boolean };

export function setWireHeight(layout:Layout,flat:boolean,index?:number):Layout {
  if(index!==undefined) return {...layout,wires:layout.wires.map((w,i)=>i===index?{...w,flat}:w)};
  return {...layout,flat,wires:layout.wires.map(w=>({...w,flat:undefined}))};
}
export type Socket = Point & { id: string; part: string; y: number; leg?:number; entry?: 'clamp'|'header'|'lead' };
export const colors = {
  Red:'#e43738', Orange:'#f97416', Yellow:'#eaa615', Lemon:'#ffe337', Lime:'#8acd28', Green:'#159569',
  Mint:'#48dfa6', Teal:'#088c96', Cyan:'#12c7df', Sky:'#76bafa', Blue:'#2475dd', Navy:'#223c88',
  Indigo:'#5144cb', Violet:'#964bdd', Purple:'#732598', Magenta:'#d432bd', Pink:'#ff70aa', Rose:'#de185c',
  Brown:'#814528', Tan:'#c79968', White:'#ffffff', Silver:'#c6cbd3', Gray:'#78818e', Black:'#303239',
};
export const sizes = {
  scaleBase:[scaleKit.radius,scaleKit.radius],scalePan:[scaleKit.radius,scaleKit.radius],
  ...moduleSizes,...perfSizes,maleHeader:[50.8,1.27],femaleHeader:[50.8,1.27],
  ...sensorMap<[number,number]>(k=>isBareSensor(k)?[11,8]:[sensors[k].width/2,sensors[k].length/2]),
  ...transistorMap<[number,number]>(()=>[10,8]),
  ...logicMap(()=>[9.66,4.05] as [number,number]),
  oled:[13.5,13.5],oledSpi:[13.5,13.5],waterPump:[34,66],armBase:[55,48],conveyor:[151,94],waterTank:[60,42],waterHose:[42,32],waterBottle:[49,31],basil:[54,54],parcel:[16,11],irRemote:[20,43],keypad:[keypadGeometry.width/2,keypadGeometry.halfLength],router:[130.1,67.5],
  camMb:[13.5,21.1],ovLens:[6.2,13.4],espCam:[13.5,20.25],dfPlayer:[11,11], speaker:[19.3,30], sdModule:[28,12], microSd:[7.5,5.5],
  chassisTwo:[100,70], chassisFour:[125,75], caster:[19,16], encoderDisc:[11.6,1.6], motorBracket:[10,3], spacer:[3.25,3.25],
  ttMotor:[39,18.6], wheel:[32.5,12.15], stepStick:[7.62,10.16], driver:[15,11.5], nano:[9,24.5], espDev:[14.1,27], nodeMcu:[12.7,26], wroomU:[13.97,25.21],
  capacitor:[9,4.5], diode:[13,4], ldr:[8,4], battery:[11,48], batteryPair:[21,48],
  batteryTriple:[31,48], batteryQuad:[41,48], buck:[33,18], relay:[23,10],
  trimmer:[11,10], activeBuzzer:[11,7], passiveBuzzer:[11,7], button:[6,7], rgb:[11.5,5], sonar:[23,17], servo:[23,20], lcd:[55,19], halfboard:[42,28],fullboard:[83,28],breadboard:[24,19], unoWifi:[36,27], mega:[55,27], uno: [41,28], resistor: [14,7], led: [11,8] };
export const initial: Layout = {
  parts: {
    uno:{x:-30,z:0}, breadboard:{x:44,z:0},
    resistor:{x:37.65,z:-7.62,holes:['BB D4','BB D9']},
    led:{x:50.35,z:-10.16,holes:['BB C11','BB C12']},
  },
  wires: [
    {a:'D13',b:'BB A4',color:colors.Red},
    {a:'BB B9',b:'BB A11',color:colors.Yellow},
    {a:'BB E12',b:'GND 2',color:colors.Blue},
  ],
};

// Millimetres, Y up. The board origin in the GLB is its lower left corner.
export const sockets: Socket[] = [...moduleContacts];
for(const part of ['maleHeader','femaleHeader'] as const)
  stripPattern.forEach((_,i)=>sockets.push({part,id:stripPin(part,i),x:stripX(i),z:0,y:stripTop(part),entry:part==='maleHeader'?'header':undefined}));
keypadLines.forEach((line,i)=>sockets.push({part:'keypad',id:keypadSocket(line),
  x:(i-3.5)*keypadGeometry.pitch, y:keypadGeometry.socketY, z:keypadGeometry.halfLength}));
function row(x: number, z: number, names: string[]) {
  names.forEach((id,i)=>{
    if (id) sockets.push({part:'uno',id,x:x+2.54*i-30,y:12.22,z:26.67-z});
  });
}
row(18.796,50.8,['SCL','SDA','AREF','GND','D13','D12','D11','D10','D9','D8']);
row(45.72,50.8,['D7','D6','D5','D4','D3','D2','D1','D0']);
row(27.94,2.54,['','IOREF','RESET','3V3','5V','GND 1','GND 2','VIN']);
row(50.8,2.54,['A0','A1','A2','A3','A4','A5']);
// ABX00087 keeps the shield headers and adds a separate 2x3 SPI header.
for(const socket of sockets.filter(s=>s.part==='uno'))
  sockets.push({...socket,part:'unoWifi',id:'R4 '+socket.id});
['MISO','5V','SCK','MOSI','RESET','GND'].forEach((name,i)=>
  sockets.push({part:'unoWifi',id:'R4 ICSP '+name,entry:'header',x:63.627+2.54*(i%2)-30,y:12.1,z:26.67-30.48+2.54*Math.floor(i/2)}));
// Arduino A000067 Rev3e CAD, relative to the board centre. XIO is a 2×18 header.
function megaPad(x:number,y:number,name:string,header=false){
  sockets.push({part:'mega',id:'MEGA '+name,x:x-50.8,y:header?12.34:12.22,z:26.67-y,...(header?{entry:'header' as const}:{})});
}
function megaRow(x:number,y:number,names:string[]){
  names.forEach((name,i)=>{if(name)megaPad(x+2.54*i,y,name)});
}
megaRow(18.796,50.8,['SCL','SDA','AREF','GND','D13','D12','D11','D10','D9','D8']);
megaRow(45.72,50.8,['D7','D6','D5','D4','D3','D2','D1','D0']);
megaRow(68.58,50.8,['D14','D15','D16','D17','D18','D19','D20','D21']);
megaRow(27.94,2.54,['','IOREF','RESET','3V3','5V','GND 1','GND 2','VIN']);
for(let i=0;i<16;i++)megaPad((i<8?50.8:73.66)+2.54*(i%8),2.54,'A'+i);
for(let i=0;i<18;i++)for(let j=0;j<2;j++)
  megaPad(93.98+2.54*j,50.8-2.54*i,i===0?'5V '+(j+1):i===17?'GND '+(j+3):'D'+(20+2*i+j));
['MISO','5V','SCK','MOSI','RESET','GND'].forEach((name,i)=>
  megaPad(63.627+2.54*(i%2),30.48-2.54*Math.floor(i/2),'ICSP '+name,true));
function freePins(part:LeadPart,ids:readonly string[]) {
  const {height,pins}=leadShape(part,{});
  pins.forEach(({tip},leg)=>sockets.push({part,id:ids[leg],leg,...tip,y:height+tip.y}));
}
// Rotate the DHT11 carrier around its posts and seat the shoulder on the board.
export const dhtMount={axis:4.36,originY:8+11.665,halfWidth:9.25,depth:3.73,top:8+11.665+18.35};
export const uprightHeader=(kind:string)=>kind==='sdModule'||kind==='dhtBlue';
freePins('resistor',['R1 A','R1 B']);
for(const k of sensorKinds){
  const header=sideHeader(k),s=sensors[k],ids=s.pins.map(n=>s.id+' '+n);
  if(isBareSensor(k))freePins(k,ids);
  else if(k==='hxAmp')ids.forEach((id,i)=>sockets.push({part:k,id,...hxHeader(i),y:11.4,entry:'header'}));
  else if(k==='loadCell')ids.forEach((id,i)=>sockets.push({part:k,id,...cellLead(i),entry:'lead'}));
  else if(header)ids.forEach((id,i)=>sockets.push({part:k,id,x:header.x+(i-(ids.length-1)/2)*2.54,z:header.z,y:header.y,entry:'header'}));
  else if(k==='dhtBlue')ids.forEach((id,i)=>sockets.push({part:k,id,x:18.35,z:(i-1)*2.54,y:dhtMount.axis,entry:'header'}));
  else if(k==='pir')ids.forEach((id,i)=>sockets.push({part:k,id,x:(i-1)*2.54,z:-10.7,y:13.43,entry:'header'}));
  else ids.forEach((id,i)=>sockets.push({part:k,id,x:(i-(ids.length-1)/2)*2.54,z:s.length/2-1.8,y:11.4,entry:'header'}));
}
for(const k of transistorKinds){
  const spec=transistorTypes[k];
  freePins(k,spec.pins.map(n=>spec.name+' '+n));
}
freePins('led',['LED +','LED −']);

export const twoLeadParts=['capacitor','diode','ldr'] as const;
export const holderSlots={battery:1,batteryPair:2,batteryTriple:3,batteryQuad:4} as const;
export function installedCells(key:Holder,p:Point) {
  return p.cells??holderSlots[key];
}
export type Holder=keyof typeof holderSlots;
export function isHolder(kind:Part):kind is Holder {return Object.hasOwn(holderSlots,kind);}
export const terminals={
  ...bridgeTerminals,
  boost:boostPins,
  conveyor:['BELT +','BELT −'],
  waterPump:['PUMP +','PUMP −'],
  ttMotor:['TT +','TT −'],
  driver:['DRV A-IB','DRV A-IA','DRV VCC','DRV GND','DRV B-IA','DRV B-IB','DRV A1','DRV A2','DRV B1','DRV B2'],
  capacitor:['CAP +','CAP −'], diode:['DIO A','DIO K'], ldr:['LDR 1','LDR 2'],
  battery:['BAT +','BAT −'],batteryPair:['PAIR +','PAIR −'],
  batteryTriple:['TRIPLE +','TRIPLE −'],batteryQuad:['QUAD +','QUAD −'],
  buck:['BUCK IN+','BUCK IN−','BUCK OUT+','BUCK OUT−'],
  relay:['RELAY IN','RELAY GND','RELAY VCC','RELAY NC','RELAY COM','RELAY NO'],
};
export type PowerPart=keyof typeof terminals;
export function isPowerPart(kind:Part):kind is PowerPart {return Object.hasOwn(terminals,kind);}
function contacts(part:PowerPart,points:number[][]) {
  points.forEach(([x,y,z],i)=>{
    const entry=part==='driver'?(i<6?'header':'clamp'):part==='ttMotor'||part==='waterPump'?'lead':isHolder(part)?'lead':part==='buck'||part==='conveyor'?'clamp':part==='relay'?(i<3?'header':'clamp'):undefined;
    sockets.push({part,id:terminals[part][i],x,y,z,entry});
  });
}
for(const kind of twoLeadParts)freePins(kind,terminals[kind]);
for(const kind of Object.keys(holderSlots) as Holder[]) contacts(kind,[[5,2.3,48],[-5,2.3,48]]);
contacts('conveyor',beltSeats.map(x=>[x,35,63]));
contacts('waterPump',[[7,2.3,65],[17,2.3,65]]);
contacts('ttMotor',[[33.35,7.23,-5.24],[33.35,7.23,3.60]]);
contacts('driver',[
  ...Array.from({length:6},(_,i)=>[13.49,10.94,(i-2.5)*2.54]),
  ...[-7.62,-2.54,2.54,7.62].map(z=>[-14.96,4.8,z])
]);
contacts('buck',[[31.37,4.8,2.54],[31.37,4.8,-2.54],[-31.37,4.8,2.54],[-31.37,4.8,-2.54]]);
contacts('relay',[[15.32,10.94,-2.54],[15.32,10.94,0],[15.32,10.94,2.54],
                  [-21.3,4.8,-5.08],[-21.3,4.8,0],[-21.3,4.8,5.08]]);

export const trimmerPins=['POT 1','POT W','POT 3'];
freePins('trimmer',trimmerPins);

export const buzzerTypes=['activeBuzzer','passiveBuzzer'] as const;
export function isBuzzer(key:string) {
  const kind=kindOf(key);
  return kind==='activeBuzzer'||kind==='passiveBuzzer';
}
export function buzzerPins(key:string) {
  const prefix=kindOf(key)==='speaker'?'SPK':kindOf(key)==='activeBuzzer'?'ABZ':'PBZ';
  return ['+','−'].map(sign=>pin(key,prefix+' '+sign));
}
for(const part of buzzerTypes)freePins(part,buzzerPins(part));

a4988Rows.forEach((row,side)=>row.forEach((name,i)=>
  sockets.push({part:'stepStick',id:a4988Id(name),x:side?6.35:-6.35,y:5.10,z:2.54*i-8.89,entry:'header'})));

export const dfPins=[['VCC','RX','TX','DAC_R','DAC_L','SPK1','GND','SPK2'],
 ['BUSY','USB-','USB+','ADKEY2','ADKEY1','IO2','GND2','IO1']];
dfPins.forEach((row,side)=>
  row.forEach((name,i)=>sockets.push({part:'dfPlayer',id:'DF '+name,x:side?8.89:-8.89,y:4.94,z:2.54*i-8.89,entry:'header'})));
buzzerPins('speaker').forEach((id,i)=>
  sockets.push({part:'speaker',id,x:i?1.27:-1.27,y:2.1,z:29.75,entry:'lead'}));
export const sdPins=['CS','SCK','MOSI','MISO','VCC','GND'] as const;
// The right-angle header runs along +X in the flat GLB. Stand it on its
// plastic shoulder at the 8 mm breadboard surface, with the slot facing up.
export const sdMount={axis:2.89,originY:8+21.05,slotX:-15.6,slotY:2.18};
sdPins.forEach((label,i)=>
  sockets.push({part:'sdModule',id:'SD '+label,x:27.76,y:2.89,z:(i-2.5)*2.54,entry:'header'}));

export const rgbChannels=['R','G','B'] as const;
freePins('rgb',['RGB R','RGB GND','RGB G','RGB B']);
freePins('button',['SW A1','SW A2','SW B1','SW B2']);
['VCC','TRIG','ECHO','GND'].forEach((name,i)=>sockets.push({
  part:'sonar',id:'SONAR '+name,x:(i-1.5)*2.54,y:1.65,z:0,
}));

// The cable face is local to the motor. Its three sockets face along +Z
// when the loose connector is resting on the work surface.
export const maxCableBends=8;
export function hasCable(kind:string):kind is 'servo'|'waterPump'{
  return kind==='servo'||kind==='waterPump';
}
const servoFace={x:-12.8,z:16};
export function cableFace(kind:'servo'|'waterPump',p:Point){
  const face=p.cableEnd??(kind==='servo'?servoFace:{x:12,z:65});
  const y=kind==='servo'?1.65:2.3-(p.support?p.rise??0:0);
  return {...face,y,turn:p.cableEnd?.turn??0};
}
function validCable(kind:string,p:Point){
  const {cableEnd:end,cableBends:bends}=p;
  if(end===undefined&&bends===undefined)return true;
  const valid=(v:CablePoint)=>v&&Number.isFinite(v.x)&&Number.isFinite(v.z)&&Math.hypot(v.x,v.z)<=500;
  return hasCable(kind)&&(end===undefined||valid(end)&&(end.turn===undefined||[0,1,2,3].includes(end.turn)))&&
    (bends===undefined||Array.isArray(bends)&&bends.length<=maxCableBends&&bends.every(valid));
}
['GND','VCC','SIG'].forEach((name,i)=>sockets.push({
  part:'servo',id:'SERVO '+name,x:servoFace.x+(i-1)*2.54,y:1.65,z:servoFace.z,
}));

// Horizontal male header on the reverse; socket marker sits on the exposed pin.
export const oledPins={
  oled:['VCC','GND','SCL','SDA'],
  oledSpi:['GND','VCC','SCL','SDA','RES','DC','CS'],
} as const;
export const isOled=(part:string):part is keyof typeof oledPins=>part==='oled'||part==='oledSpi';
export const oledId=(part:string,name:string)=>(part==='oledSpi'?'OLED-S ':'OLED ')+name;
for(const part of ['oled','oledSpi'] as const){
  const pins=oledPins[part];
  pins.forEach((name,i)=>sockets.push({part,id:oledId(part,name),x:(i-(pins.length-1)/2)*2.54,z:-11.45,y:4.35,entry:'header'}));
}
for(const part of logicKinds){
  const {leads,ground:row}=logicChips[part];
  leads.forEach((n,i)=>sockets.push({part,id:logicId(part,n),x:(i%row-(row-1)/2)*2.54,z:i<row?3.81:-3.81,y:1.57,entry:'header'}));
}
// Seat the narrow tail below the top surface. The broad shoulder stays visible.
export const logicHeight=(base:Point,wired:boolean)=>base.holes?8.04:wired?17:3.3;
export const lcdPins=['GND','VCC','SDA','SCL'] as const;
lcdPins.forEach((name,i)=>sockets.push({part:'lcd',id:'LCD '+name,x:-45,y:4.495,z:i*2.54-13.08}));
for(const part of ['espDev','espCam','nodeMcu','wroomU','nano'] as const) {
  for(const {x,z,id} of headerPins(part)) sockets.push({part,x,z,id,y:11.78,entry:'header'});
}
export const nanoIcsp=['MISO','5V','SCK','MOSI','RST','GND'] as const;
nanoIcsp.forEach((name,i)=>sockets.push({part:'nano',id:'NANO ICSP '+name,entry:'header',
  x:(1-Math.floor(i/2))*2.54,y:19.45,z:i%2?-17.6784:-20.2184}));
export const isIcsp=(s:Socket)=>s.id.includes(' ICSP ');
// The unconnected board rests on its posts. A wired board rests on its
// underside plug boots, leaving room for the flexible lead to turn outward.
export function espHeight(p:Point,wired:boolean,nano=false) {
  return p.holes?1.54:p.flipped?(nano?(wired?24:19.45):espFlipHeight):wired?11:0;
}
export const lcdFlipHeight=20.2;
export function dfHeight(base:Point,wired:boolean){
  return base.holes?8.04:wired?17:6.24;
}
// Millimetres from the board origin to the bottom USB lip and the pin plane.
export const cameraMount={center:21.25,depth:9};
export const pirLift=(wired:boolean)=>wired?8.3:0;
export function socketPoint(base:Point,s:Socket,wired=false) {
  const h=lift(s.part,base);
  const kind=kindOf(s.part);
  if(hasCable(kind)){
    const face=cableFace(kind,base);
    const pin=worldPoint(face,{x:s.x-(kind==='servo'?servoFace.x:12),z:0});
    return {...worldPoint(base,pin),y:h+face.y};
  }
  if(isStrip(kind))return {...worldPoint(base,{x:s.x+(40-(base.pinCount??40))*1.27,z:0}),y:h+stripBase(!!base.holes)+s.y};
  if(s.leg!==undefined&&hasLeads(kind)){
    if(base.holes){
      const [x,z]=leadTypes[kind].pins[s.leg];
      return {...worldPoint(base,{x,z}),y:h+8};
    }
    const shape=leadShape(kind,base,wired),{tip}=shape.pins[s.leg];
    return {...worldPoint(base,tip),y:h+shape.height+tip.y};
  }
  if(kind==='pir')return {...worldPoint(base,s),y:h+pirLift(wired)+s.y};
  if(uprightHeader(kind)&&base.holes)
    return {...worldPoint(base,{x:-s.z,z:0}),y:h+8};
  if(isLogic(kindOf(s.part)))return {...worldPoint(base,{x:s.x,z:base.holes&&!perfKind(byId.get(base.holes[0])?.part??'')?Math.sign(s.z)*5.08:s.z}),y:h+logicHeight(base,wired)+s.y};
  if(kind==='tft')return {...worldPoint(base,{x:s.x,z:base.holes?0:s.z}),y:h+dfHeight(base,wired)+s.y};
  if(kind==='tbBridge')return {...worldPoint(base,s),y:h+dfHeight(base,wired)+s.y};
  if(isOled(kindOf(s.part)))return {...worldPoint(base,{x:s.x,z:base.holes?0:s.z}),y:h+dfHeight(base,wired)+s.y};
  if(kindOf(s.part)==='stepStick'||kindOf(s.part)==='dfPlayer')return {...worldPoint(base,s),y:h+dfHeight(base,wired)+s.y};
  if(kindOf(s.part)==='espCam'&&base.upright)
    return {...worldPoint(base,{x:s.x,z:Math.min(s.y,6.46)-cameraMount.depth}),y:h+cameraMount.center-s.z};
  if(isCarrier(kindOf(s.part))) {
    const x=base.flipped?-s.x:s.x;
    return {...worldPoint(base,{x,z:s.z}),y:h+espHeight(base,wired,kindOf(s.part)==='nano')+(base.flipped?(isIcsp(s)?-s.y:0):s.y)};
  }
  if(kindOf(s.part)==='ttMotor')return {...worldPoint(base,s),y:s.y+h};
  const flipped=base.flipped && (kind==='lcd'||kind==='tcrt');
  return {...worldPoint(base,flipped?{x:-s.x,z:s.z}:s),y:h+(flipped?(kind==='tcrt'?tcrtSpec.height:lcdFlipHeight)-s.y:s.y)};
}

// Positions in millimetres. Socket coordinates are where the user points.
// Female plugs slide down the post. Male plugs seat against the clamp mouth.
export function jumperSeat(base:Point,s:Socket) {
  const kind=kindOf(s.part);
  if(s.leg!==undefined&&hasLeads(kind)){
    const [x,z,,tx,tz]=leadTypes[kind].pins[s.leg];
    const alongZ=tx===x||(kind==='rgb'&&Math.abs(x)<2);
    const direction={...spin(alongZ?0:Math.sign(tx-x),alongZ?Math.sign(tz-z):0,base.turn??0),y:0};
    return {...socketPoint(base,s,true),direction,female:false};
  }
  if(hasCable(kind)){
    const tip=socketPoint(base,s);
    const direction={...spin(0,1,(base.turn??0)+cableFace(kind,base).turn),y:0};
    const setback=kind==='waterPump'?2:0;
    return {...tip,x:tip.x-setback*direction.x,z:tip.z-setback*direction.z,direction,female:kind==='waterPump'};
  }
  if(kind==='pir')return {...worldPoint(base,s),direction:{x:0,y:-1,z:0},female:true,y:lift(s.part,base)+pirLift(true)+8.7};
  if(isLogic(kind))return {...worldPoint(base,s),direction:{x:0,y:-1,z:0},female:true,y:lift(s.part,base)+logicHeight(base,true)};
  if(kind==='tft'||kind==='tbBridge'||isOled(kind)||kind==='stepStick'||kind==='dfPlayer')return {...worldPoint(base,s),direction:{x:0,y:-1,z:0},female:true,y:lift(s.part,base)+dfHeight(base,true)};
  if(isCarrier(kind)) {
    const tip=socketPoint(base,s,true);
    if(kind==='espCam'&&base.upright){
      return {...tip,direction:{...spin(0,-1,base.turn??0),y:0},female:true};
    }
    const sign=base.flipped?-1:1;
    const y=lift(s.part,base)+espHeight(base,true,kind==='nano')+sign*(isIcsp(s)?13.14:6.46);
    return {direction:{x:0,y:isIcsp(s)?sign:-sign,z:0},female:true,x:tip.x,y,z:tip.z};
  }
  const outward=kind==='conveyor'?{x:0,z:1}:kind==='pcaPwm'&&s.entry==='clamp'?{x:0,z:-1}:kind==='pcaPwm'&&s.x<-32?{x:-1,z:0}:kind==='lBridge'&&s.entry==='clamp'&&s.z>20?{x:0,z:1}:kind==='keypad'||(isSensor(kind)&&sideHeader(kind))?{x:0,z:1}:kind==='dhtBlue'||kind==='ttMotor'||kind==='sdModule'?{x:1,z:0}:s.entry==='clamp'?{x:Math.sign(s.x),z:0}:s.entry==='lead'?{x:0,z:1}:
    kind==='lcd'?{x:base.flipped?1:-1,z:0}:kind==='sonar'?{x:0,z:-1}:undefined;
  const direction=outward?{...spin(outward.x,outward.z,base.turn??0),y:0}:{x:0,y:1,z:0};
  const female=s.entry==='header'||s.entry==='lead'||kind==='lcd'||kind==='sonar';
  const offset=(kind==='pcaPwm'||kind==='lBridge')&&s.entry==='header'?-6:kind==='maleHeader'?-6:s.entry==='header'?-6.7:s.entry==='lead'?-2:kind==='sonar'?-1.2:kind==='lcd'?-3.1:0;
  const tip=socketPoint(base,s);
  return {direction,female,x:tip.x+offset*direction.x,y:tip.y+offset*direction.y,z:tip.z+offset*direction.z};
}

export const boardSpecs={
  breadboard:{columns:17,prefix:'BB',rail:0},
  halfboard:{columns:30,prefix:'BBH',rail:25},
  fullboard:{columns:63,prefix:'BBF',rail:50},
};
export type BoardKind=keyof typeof boardSpecs;
export function isBreadboard(key:string){return Object.hasOwn(boardSpecs,kindOf(key));}
export function isBoard(key:string) {return !!perfKind(key)||Object.hasOwn(boardSpecs,kindOf(key));}
function makeHoles(part:BoardKind) {
  const {columns,prefix,rail}=boardSpecs[part];
  const list:Socket[]=[];
  function hole(name:string,x:number,z:number) {
    list.push({id:prefix+' '+name,part,x:x*2.54,z:z*2.54,y:8});
  }
  for(let r=0;r<10;r++) for(let c=0;c<columns;c++) {
    hole('ABCDEFGHIJ'[r]+(c+1),c-(columns-1)/2,r<5?r-6:r-3);
  }
  // Each bus has groups of five contacts and an unbroken conductor.
  const length=rail+rail/5-2;
  for(const side of [-1,1]) for(const sign of ['+','-']) for(let i=0;i<rail;i++) {
    hole((side<0?'T':'B')+sign+(i+1),i+Math.floor(i/5)-length/2,side*(sign==='+'?9:8));
  }
  return list;
}
const perfPads=Object.fromEntries(perfKinds.map(k=>[k,perfHoles(k)])) as Record<PerfKind,Socket[]>;
export const boardHoles={...perfPads,breadboard:makeHoles('breadboard'),halfboard:makeHoles('halfboard'),fullboard:makeHoles('fullboard')};
for(const list of Object.values(boardHoles)) sockets.push(...list);
export const byId=new Map(sockets.map(s=>[s.id,s]));
// Only the wire cage of a screw terminal accepts multiple conductors.
// The control header on the same board remains single-occupancy.
export function isScrewTerminal(id:string){return byId.get(id)?.entry==='clamp'}
export function socketOccupant(wires:Wire[],id:string){
  return isScrewTerminal(id)?-1:wires.findIndex(w=>w.a===id||w.b===id);
}
export function wirePair(a:string,b:string){return a<b?a+'|'+b:b+'|'+a}
export const parts=Object.keys(initial.parts) as Part[];

export function kindOf(key:string):Part {
  return key.replace(/\d+$/,'') as Part;
}

export function nextId(layout:Layout,kind:Part) {
  if(!layout.parts[kind] || layout.parts[kind].hidden) return kind;
  let i=2;
  while(layout.parts[kind+i]) i++;
  return kind+i;
}

export function pin(key:string,id:string) {
  const kind=kindOf(key);
  if(kind==='unoWifi')return 'R4'+key.slice(kind.length)+' '+id.replace(/^R4 /,'');
  if(kind==='mega'&&!id.startsWith('MEGA '))id='MEGA '+id;
  if(kind===key) return id;
  const n=key.slice(kind.length);
  if(kind==='uno') return 'U'+n+' '+id;
  if(isTransistor(kind)||isSensor(kind))return id.replace(' ','#'+n+' ');
  if(isControllerModule(kind)||isStrip(kind)||perfKind(key)||isLogic(kind)||kind==='stepStick'||kind==='keypad')return id.replace(' ',n+' ');
  return id.replace(/^(BB[HF]?|MEGA|CAM|NANO|ESP|MCU|WROOM|SERVO|SONAR|CAP|DIO|LDR|BAT|PAIR|TRIPLE|QUAD|BUCK|DRV|TT|BELT|PUMP|RELAY|POT|DF|SPK|SD|ABZ|PBZ|RGB|SW|OLED-S|OLED|LCD|LED|R1)/,prefix=>(prefix==='R1'?'R':prefix)+n);
}

const templates=new Map<string,Socket[]>();
export function getSockets(layout:Layout) {
  return Object.keys(layout.parts).flatMap(key=>{
    if(!templates.has(key)) {
      const list=sockets.filter(s=>s.part===kindOf(key)).map(s=>({...s,part:key,id:pin(key,s.id)}));
      templates.set(key,list);
      for(const socket of list) byId.set(socket.id,socket);
    }
    const list=templates.get(key)!;
    return isStrip(kindOf(key))?list.slice(0,layout.parts[key].pinCount??40):list;
  });
}

// Quarter turns clockwise in the x/z plane as seen from above.
function spin(x:number,z:number,turn:number) {
  switch((turn+4)%4) {
    case 1:return {x:-z,z:x};
    case 2:return {x:-x,z:-z};
    case 3:return {x:z,z:-x};
    default:return {x,z};
  }
}

export function worldPoint(base:Point,p:Pick<Point,"x"|"z">) {
  const offset=spin(p.x,p.z,base.turn??0);
  return {x:base.x+offset.x,z:base.z+offset.z};
}

// Leave the lens visible from above when a wire crosses the free leads.
// A guide belongs to the rendered cable only, so moving the part recomputes it.
export function rgbWireGuide(layout:Layout,id:string,other:Point) {
  const socket=byId.get(id);
  if(!socket || kindOf(socket.part)!=='rgb') return;
  const base=layout.parts[socket.part];
  if(!base || base.holes) return;
  const start=socketPoint(base,socket,true);
  const dx=other.x-start.x, dz=other.z-start.z;
  const length=Math.hypot(dx,dz);
  if(!length) return;
  const x=start.x-base.x, z=start.z-base.z;
  const along=-(x*dx+z*dz)/length;
  const across=(z*dx-x*dz)/length;
  if(along<=0 || along>=length || Math.abs(across)>=4.25) return;
  // Give the outer R and B wires a wider arc than the inner pair.
  const radius=Math.abs(socket.x)>8?8.8:6.6;
  const offset=(across<0?-radius:radius)/length;
  return {x:base.x-dz*offset,z:base.z+dx*offset};
}

export function boundsOf(key:string,turn=0) {
  const [w,h]=sizes[kindOf(key)];
  return turn%2?[h,w]:[w,h];
}

// Local X/Z limits in mm from the GLBs.
// Keep camera/label margins out of contact tests. Protruding connectors only
// occupy their own strip, even after a quarter turn or a board flip.
type Limits=[number,number,number,number];
const solids:Partial<Record<Part,Limits[]>>={
  unoWifi:[[-30,38.58,-26.67,26.67],[-30.86,-30,-15.97,-6.43],[-32.45,-30,13.72,22.86]],
  mega:[[-50.8,50.8,-26.67,26.67],[-57.34,-50.8,-17.72,-5.15],[-53.25,-50.8,13.72,22.86]],
  uno:[[-30,38.58,-26.67,26.67],[-36.54,-30,-17.72,-5.15],[-32.45,-30,13.72,22.86]],
  nano:[[-8.9,8.9,-21.6,23.59]],espDev:[[-14.11,14.11,-25.91,26.91]],
  wroomU:[[-13.98,13.98,-24.14,25.22]],
  nodeMcu:[[-12.71,12.71,-24.14,26.01]],
  lcd:[[-40,40,-18,18],[-47.43,-40,-14.34,-4.2]],
  keypad:[[-35,35,-81,-4],[-10.16,10.16,-4,81]],
  sdModule:[[-21,21,-12,12],[21,27.76,-7.62,7.62]],
  stepStick:[[-7.62,7.62,-10.16,10.16]],
  dfPlayer:[[-10.15,10.15,-10.25,10.93]],
  speaker:[[-19.2,19.2,-12.6,12.6],[-2.52,3.7,12.6,29.75]],
  buck:[[-32.5,32.5,-17.5,17.5]],relay:[[-22.5,22.5,-9,9]],
  driver:[[-15.21,15,-11.5,11.5]],
  conveyor:[[-151,151,-43,43],[95,150,43,94]],
  waterPump:[[-19.5,18.6,-12.5,12.5]],
  ttMotor:[[-38.6,33.35,-12.23,11.41],[-25.2,-18.8,-18.6,18.6]],
  servo:[[-10.92,22.12,-9.3,3.4]],
  sonar:[[-22.41,22.41,-1.22,13.78]],
};
export const contactGap=.1;
// The moulded body is 1 mm narrower than the picking bounds on each axis.
// Keep only the solver's clearance at the seam. Each board retains its nets.
export function breadboardSeats(key:string,p:Point){
  const [w,d]=boundsOf(key).map(half=>2*half-1+contactGap);
  return [{x:w,z:0},{x:-w,z:0},{x:0,z:d},{x:0,z:-d}].map(edge=>worldPoint(p,edge));
}
export function matchingEdge(key:string,p:Point,other:string,q:Point){
  return key!==other&&isBreadboard(key)&&kindOf(key)===kindOf(other)&&
    !p.hidden&&!q.hidden&&!p.support&&!q.support&&p.deck===q.deck&&
    (p.turn??0)%2===(q.turn??0)%2&&
    breadboardSeats(key,p).some(edge=>Math.hypot(q.x-edge.x,q.z-edge.z)<1e-5);
}

export function separateBreadboard(layout:Layout,key:string):Layout{
  const part=layout.parts[key];
  if(!part?.clips?.length)return layout;
  const parts={...layout.parts};
  for(const id of [key,...part.clips]){
    const next={...parts[id]};
    const clips=id===key?[]:next.clips?.filter(k=>k!==key);
    if(clips?.length)next.clips=clips;
    else delete next.clips;
    parts[id]=next;
  }
  return {...layout,parts};
}

// The flexible run may cross raised parts. Only the motor and the loose
// connector occupy placement space, never the empty area between them.
function cableBox(kind:'waterPump'|'servo',p:Point):Limits{
  const face=cableFace(kind,p);
  const half=kind==='servo'?3.85:5.7;
  const centre=worldPoint(face,{x:0,z:-5.7});
  const [w,d]=face.turn%2?[5.7,half]:[half,5.7];
  return [centre.x-w,centre.x+w,centre.z-d,centre.z+d];
}
export function contactBoxes(key:string,p:Point) {
  const kind=kindOf(key),[w,d]=sizes[kind];
  let boxes:Limits[]=solids[kind]??(perfKind(key)?[[-w,w,-d,d]]:isBoard(key)?[[-w+.5,w-.5,-d+.5,d-.5]]:
    isHolder(kind)?[[-w,w,-38.21,38.21],[-6,6,38.21,48]]:[[-w,w,-d,d]]);
  if(hasCable(kind))boxes=p.armJoint!==undefined?[cableBox(kind,p)]:[...boxes,cableBox(kind,p)];
  if(kind==='waterHose'){
    if(p.pumpId&&p.outletId)return [];
    if(p.pumpId||p.outletId)boxes=[[-4,4,-4,4]];
  }
  if(isStrip(kind)){
    const half=(p.pinCount??40)*1.27;
    boxes=[[-half,half,-1.26,1.26]];
  }
  if(kind==='dhtBlue'&&p.holes)boxes=[[-dhtMount.halfWidth,dhtMount.halfWidth,-dhtMount.depth,dhtMount.depth]];
  if(isProbeKit(kind))boxes=probeParts(kind,p).boxes;
  if(hasLeads(kind)&&!p.holes){
    const {halfWidth,halfDepth,radius,pins}=leadShape(kind,p);
    boxes=[[-halfWidth,halfWidth,-halfDepth,halfDepth]];
    for(const {x,z,tip} of pins)boxes.push([Math.min(x,tip.x)-radius,Math.max(x,tip.x)+radius,
      Math.min(z,tip.z)-radius,Math.max(z,tip.z)+radius]);
  }
  const flip=p.flipped && (kind==='lcd'||isCarrier(kind))?-1:1;
  return boxes.map(([left,right,back,front])=>{
    const center=worldPoint(p,{x:flip*(left+right)/2,z:(back+front)/2});
    const width=(right-left)/2,depth=(front-back)/2;
    return (p.turn??0)%2?{...center,w:depth,d:width}:{...center,w:width,d:depth};
  });
}
type ContactBox=ReturnType<typeof contactBoxes>[number];
function intersects(a:ContactBox,b:ContactBox){
  return Math.abs(a.x-b.x)<a.w+b.w+contactGap-1e-7 && Math.abs(a.z-b.z)<a.d+b.d+contactGap-1e-7;
}
export function contactsOverlap(a:ContactBox[],b:ContactBox[]){
  return a.some(rect=>b.some(other=>intersects(rect,other)));
}

export function placedBounds(key:string,p:Point){
  if(isStrip(kindOf(key))){
    const half=(p.pinCount??40)*1.27;
    return (p.turn??0)%2?[1.27,half]:[half,1.27];
  }
  if(kindOf(key)==='dhtBlue'&&p.holes)return (p.turn??0)%2?[dhtMount.depth,dhtMount.halfWidth]:[dhtMount.halfWidth,dhtMount.depth];
  if(kindOf(key)==='sdModule'&&p.holes)return (p.turn??0)%2?[3,12]:[12,3];
  return boundsOf(key,p.turn);
}

export function placementExtent(key:string,p:Point){
  const kind=kindOf(key);
  if(hasCable(kind)){
    const [w,d]=p.armJoint===undefined?sizes[kind]:[0,0];
    const [x0,x1,z0,z1]=cableBox(kind,p);
    const bends=p.cableBends??[];
    const left=Math.min(-w,x0,...bends.map(b=>b.x-2));
    const right=Math.max(w,x1,...bends.map(b=>b.x+2));
    const back=Math.min(-d,z0,...bends.map(b=>b.z-2));
    const front=Math.max(d,z1,...bends.map(b=>b.z+2));
    const center=worldPoint(p,{x:(left+right)/2,z:(back+front)/2});
    const width=(right-left)/2,depth=(front-back)/2;
    return (p.turn??0)%2?{...center,w:depth,d:width}:{...center,w:width,d:depth};
  }
  if(!isProbeKit(kind)){
    const [w,d]=placedBounds(key,p);
    return {x:p.x,z:p.z,w,d};
  }
  const {boxes,auto}=probeParts(kind,p);
  for(const {x,z} of p.probeBends??(p.soilSeat?[]:[auto]))boxes.push([x-2,x+2,z-2,z+2]);
  const left=Math.min(...boxes.map(b=>b[0])),right=Math.max(...boxes.map(b=>b[1]));
  const back=Math.min(...boxes.map(b=>b[2])),front=Math.max(...boxes.map(b=>b[3]));
  const center=worldPoint(p,{x:(left+right)/2,z:(back+front)/2});
  const w=(right-left)/2,d=(front-back)/2;
  return (p.turn??0)%2?{...center,w:d,d:w}:{...center,w,d};
}

// The root of the moisture probe stays at the comparator. The fork is
// anchored relative to the pot so moving either end only changes the leads.
export function soilAnchor(layout:Layout,key:string){
  const base=layout.parts[key],seat=base?.soilSeat;
  if(!seat)return;
  const pot=layout.parts[seat.pot];
  if(!pot||pot.hidden)return;
  return {...localPoint(base,worldPoint(pot,seat)),height:lift(seat.pot,pot)+soilHeight-lift(key,base)};
}

export function insertProbe(layout:Layout,key:string,pot:string,at:Point):Layout|undefined{
  const base=layout.parts[key],plant=layout.parts[pot];
  if(!base||base.hidden||kindOf(key)!=='soilProbe'||kindOf(pot)!=='basil'||!plant||plant.hidden||
     base.deck!==plant.deck)return;
  const local=localPoint(plant,at);
  const radius=Math.hypot(local.x,local.z);
  if(!Number.isFinite(radius)||radius>45)return;
  // Keep both 21 mm-wide tines inside the rim and away from the central stem.
  const r=Math.max(16,Math.min(radius,31));
  const x=radius>.01?local.x*r/radius:0,z=radius>.01?local.z*r/radius:r;
  if(Object.entries(layout.parts).some(([id,q])=>id!==key&&!q.hidden&&q.soilSeat?.pot===pot&&
    Math.hypot(x-q.soilSeat.x,z-q.soilSeat.z)<22))return;
  const point={...base,soilSeat:{pot,x,z}};
  return {...layout,parts:{...layout.parts,[key]:point}};
}

// A library drop on the soil also needs a free patch of mat for the separate PCB.
export function dropSoilKit(layout:Layout,key:string,pot:string,at:Point){
  const plant=layout.parts[pot];
  if(!plant||plant.deck)return;
  const initial={...layout,parts:{...layout.parts,[key]:{x:0,z:0}}};
  const seated=insertProbe(initial,key,pot,at);
  if(!seated)return;
  const target=worldPoint(plant,seated.parts[key].soilSeat!);
  const choices=[0,1,2,3].map(turn=>{
    const axis=spin(0,1,turn);
    return {turn,score:axis.x*(target.x-plant.x)+axis.z*(target.z-plant.z)};
  }).sort((a,b)=>b.score-a.score);
  const {bx,bz}=probeParts('soilProbe',{});
  for(const distance of [96,119,142,80])for(const {turn} of choices)for(const shift of [0,29,-29,58,-58]){
    const center=worldPoint({...plant,turn},{x:shift-bx,z:distance-bz});
    const placed=place(seated,key,center,turn,true);
    if(placed&&!placed.parts[key].deck)return placed;
  }
}

// The chassis translates and rotates independently of the work surface.
export function soilLinksFit(parts:Layout['parts']){
  return Object.values(parts).every(p=>!p.soilSeat||
    (parts[p.soilSeat.pot] && parts[p.soilSeat.pot].deck===p.deck));
}

// Only the sensing head moves. Keep the signal board and its wired pins fixed.
export function editCable(layout:Layout,key:string,patch:Pick<Point,'cableBends'|'cableEnd'>):Layout|undefined{
  const prev=layout.parts[key],kind=kindOf(key);
  if(!hasCable(kind)||!prev||prev.hidden)return;
  const p={...prev,...patch};
  if(!validCable(kind,p))return;
  const a=placementExtent(key,p);
  if(!insideMat(layout.matSize,a,a.w,a.d))return;
  if('cableEnd' in patch){
    const footprint=contactBoxes(key,p),body=footprint[0],plug=footprint.at(-1)!;
    const onArm=jointIndex(layout,key)>=0;
    if(!onArm&&intersects(body,plug))return;
    const y=lift(key,p)+cableFace(kind,p).y;
    for(const [id,q] of Object.entries(layout.parts)){
      if(id===key||q.hidden||p.deck===id||topOf(id,q)<=y-1.6||lift(id,q)>=y+1.6)continue;
      const boxes=contactBoxes(id,q);
      if(!layout.parts.armBase&&jointIndex(layout,id)>=0)boxes.shift();
      if(boxes.some(b=>intersects(b,plug)))return;
    }
  }
  return {...layout,parts:{...layout.parts,[key]:p}};
}

export function editProbe(layout:Layout,key:string,patch:Pick<SensorOptions,'probeOffset'|'probeBends'>):Layout|undefined{
  const prev=layout.parts[key],kind=kindOf(key);
  if(!isProbeKit(kind)||!prev||prev.hidden)return;
  if(prev.soilSeat&&'probeOffset' in patch&&patch.probeOffset===undefined){
    // Leave a seated fork on a clear patch beside its board. A simple reset
    // can otherwise put the tines through the pot or another component.
    const unseated={...prev};delete unseated.soilSeat;
    const source={...layout,parts:{...layout.parts,[key]:unseated}};
    for(const offset of [prev.probeOffset,undefined,{x:57,z:0},{x:0,z:42},{x:57,z:42},{x:0,z:-40},{x:57,z:-40}]){
      const result=editProbe(source,key,{...patch,probeOffset:offset});
      if(result)return result;
    }
    return;
  }
  const point={...prev,...patch};
  if('probeOffset' in patch)delete point.soilSeat;
  if(!validSensor(kind,point))return;
  const extent=placementExtent(key,point);
  if(!insideMat(layout.matSize,extent,extent.w,extent.d))return;
  if('probeOffset' in patch){
    const boxes=contactBoxes(key,point),head=boxes.slice(2);
    if(contactsOverlap(head,boxes.slice(0,2)))return;
    for(const [id,p] of Object.entries(layout.parts)){
      if(id===key||p.hidden||point.support===id||point.deck===id||
        topOf(id,p)<=lift(key,point)||lift(id,p)>=topOf(key,point))continue;
      if(contactsOverlap(head,contactBoxes(id,p)))return;
    }
  }
  return {...layout,parts:{...layout.parts,[key]:point}};
}

export function fitsMat(layout:Layout,size:MatSize){
  if(layout.physics?.trackDesign&&!fitsTrack(layout.physics.trackDesign,size))return false;
  return Object.entries(layout.parts).every(([id,p])=>{
    if(p.hidden)return true;
    const a=placementExtent(id,p);
    return insideMat(size,a,a.w,a.d);
  })&&layout.wires.every(w=>!w.bends||w.bends.every(p=>insideMat(size,p)));
}

export const exposedWhenMounted=(s:Socket)=>isIcsp(s)||isStrip(kindOf(s.part));
export function available(layout:Layout,s:Socket) {
  const part=layout.parts[s.part];
  if(!part || part.hidden || (kindOf(s.part)==='espCam'&&!!accessory(layout,s.part,'camMb')) || (part.holes && !exposedWhenMounted(s))) return false;
  if(kindOf(s.part)==='femaleHeader'){
    const at=socketPoint(part,s);
    for(const [key,p] of Object.entries(layout.parts)){
      if(!onHeaders(p))continue;
      if(p.holes!.includes(s.id)||footprints(key,p).some(b=>overlap(b,{...at,w:1.23,h:1.23})))return false;
    }
  }
  if(isBoard(s.part)) {
    const hole=worldPoint(part,s);
    const plug:Footprint={...hole,w:1.23,h:1.23};
    for(const [key,p] of Object.entries(layout.parts)) {
      if(p.hidden || !p.holes) continue;
      if(p.holes.includes(s.id) || footprints(key,p).some(shape=>overlap(shape,plug))) return false;
    }
  }
  return true;
}

export function boardAt(layout:Layout,point:Point) {
  return Object.keys(layout.parts).filter(key=>isBoard(key)&&!layout.parts[key].hidden)
    .sort((a,b)=>lift(b,layout.parts[b])-lift(a,layout.parts[a])).find(key=>{
    const p=layout.parts[key];
    if(!isBoard(key)||p.hidden) return false;
    const [w,h]=boundsOf(key,p.turn);
    return Math.abs(point.x-p.x)<w && Math.abs(point.z-p.z)<h;
  });
}

function coordinate(p:Point,dx=0,dz=0) {
  return (Math.round(p.x/1.27)+dx*2)+','+(Math.round(p.z/1.27)+dz*2);
}
const grids=new Map(Object.entries(boardHoles).map(([kind,list])=>[kind,new Map(list.map(s=>[coordinate(s),s]))]));
type Footprint=Point & ({r:number}|{w:number;h:number});

function footprints(key:string,p:Point):Footprint[] {
  if(kindOf(key)==='capacitor') return [{...p,r:3.2}];
  if(kindOf(key)==='ldr') return [{...p,r:2.56}];
  if(isBuzzer(key)) return [{...p,r:6}];
  if(kindOf(key)==='led') return [{...p,r:2.52}];
  if(kindOf(key)==='rgb') return [{...p,r:2.68}];
  const rect=(w:number,h:number)=>p.turn && p.turn%2?{...p,w:h,h:w}:{...p,w,h};
  const kind=kindOf(key);
  if(isTransistor(kind)||isBareSensor(kind)){
    const {halfWidth,halfDepth}=leadShape(kind,p);
    return [rect(halfWidth,halfDepth),rect(2.82,.26)];
  }
  if(isStrip(kind))return [rect((p.pinCount??40)*1.27-.01,1.26)];
  if(isLogic(kind))return [rect(9.655,3.96)];
  if(kind==='tbBridge')return [rect(10.15,10.15)];
  if(kind==='tft')return [{...rect(17.3,28),...worldPoint(p,{x:0,z:26})}];
  if(isOled(kind))return [{...rect(13.45,13.45),...worldPoint(p,{x:0,z:11.45})}];
  if(kind==='stepStick')return [rect(7.62,10.16)];
  if(kind==='dfPlayer')return [rect(10.15,10.25)];
  if(kind==='dhtBlue')return [rect(dhtMount.halfWidth,dhtMount.depth)];
  if(kind==='sdModule')return [{...rect(12,2.1),...worldPoint(p,{x:0,z:-.84})}];
  if(isCarrier(kind)) {
    const {width,length}=headerBoards[kind];
    // Allow a header sleeve to sit against the bevel of the PCB edge.
    return [rect(width/2-.16,length/2),{...rect(3.8,1.1),...worldPoint(p,{x:0,z:length/2+.65})}];
  }
  if(kind==='diode'){
    const {halfWidth,halfDepth,radius}=leadShape(kind,p);
    return [rect(halfWidth+.1,halfDepth),rect(7.62+radius,radius)];
  }
  if(kindOf(key)==='trimmer') return [rect(4.77,4.77)];
  if(kindOf(key)==='button') return [rect(3.08,3.08)];
  if(kindOf(key)==='sonar') return [
    {...rect(22.4,1.9),...worldPoint(p,{x:0,z:1.2})},
    ...[-12.83,12.83].map(x=>({...rect(8,5.6),...worldPoint(p,{x,z:8.2})})),
  ];
  if(kindOf(key)!=='resistor') return [];
  const body=resistorPackage(p.resistorWatts);
  return [rect(body.length/2+.01,body.diameter/2+.02),rect(6.35+body.lead/2,body.lead/2)];
}

function overlap(a:Footprint,b:Footprint) {
  const dx=Math.abs(a.x-b.x),dz=Math.abs(a.z-b.z);
  if('r' in a && 'r' in b) return Math.hypot(dx,dz)<a.r+b.r;
  if('r' in a && 'w' in b) return Math.hypot(Math.max(0,dx-b.w),Math.max(0,dz-b.h))<a.r;
  if('w' in a && 'r' in b) return overlap(b,a);
  if('w' in a && 'w' in b) return dx<a.w+b.w && dz<a.h+b.h;
  return false;
}
const leadPatterns={
  tbBridge:tbPattern,tft:tftPins.map((_,i)=>[i,0]),
  maleHeader:stripPattern,femaleHeader:stripPattern,
  dhtWhite:[[0,0],[1,0],[2,0],[3,0]],
  dallas:[[0,0],[1,0],[2,0]],infrared:[[0,0],[1,0],[2,0]],
  ...transistorMap(()=>[[0,0],[1,0],[2,0]]),
  ...logicMap(kind=>logicPattern(kind,false)),
  oled:oledPins.oled.map((_,i)=>[i,0]),oledSpi:oledPins.oledSpi.map((_,i)=>[i,0]),
  dhtBlue:sensors.dhtBlue.pins.map((_,i)=>[-i,0]),
  sdModule:sdPins.map((_,i)=>[-i,0]),
  stepStick:a4988Rows.flatMap((row,side)=>row.map((_,i)=>[side*5,i])),
  dfPlayer:dfPins.flatMap((row,side)=>row.map((_,i)=>[side*7,i])),
  nano:headerPins('nano').map(s=>[s.dx,s.dz]),
  espCam:headerPins('espCam').map(s=>[s.dx,s.dz]),
  espDev:headerPins('espDev').map(s=>[s.dx,s.dz]),
  wroomU:headerPins('wroomU').map(s=>[s.dx,s.dz]),
  nodeMcu:headerPins('nodeMcu').map(s=>[s.dx,s.dz]),
  capacitor:[[0,0],[1,0]],diode:[[0,0],[6,0]],ldr:[[0,0],[1,0]],
  trimmer:[[0,0],[1,-1],[2,0]],
  activeBuzzer:[[0,0],[3,0]],passiveBuzzer:[[0,0],[3,0]],
  led:[[0,0],[1,0]],resistor:[[0,0],[5,0]],rgb:[[0,0],[1,0],[2,0],[3,0]],
  button:[[0,0],[0,-4],[2,0],[2,-4]],
  sonar:[[0,0],[1,0],[2,0],[3,0]],
};

export function isMountable(key:string):key is keyof typeof leadPatterns {
  return Object.hasOwn(leadPatterns,key);
}

// Mounting uses the lead sockets. A separate ICSP header stays exposed.
export function hasWiredLeads(layout:Layout,key:string) {
  return layout.wires.some(w=>[w.a,w.b].some(id=>{
    const socket=byId.get(id);
    return socket?.part===key&&!exposedWhenMounted(socket);
  }));
}

export function headerPad(layout:Layout,id:string){
  const socket=byId.get(id);
  if(!socket||kindOf(socket.part)!=='femaleHeader')return;
  return layout.parts[socket.part]?.holes?.[Number(id.split(' ')[1])-1];
}

export function holdsBoard(layout:Layout,key:string){
  return kindOf(key)==='femaleHeader'&&Object.values(layout.parts).some(p=>
    onHeaders(p)&&p.holes!.some(id=>byId.get(id)?.part===key));
}

function femaleRows(layout:Layout,count:number){
  const rows:FemaleRow[]=[];
  for(const [key,base] of Object.entries(layout.parts)){
    const n=base.pinCount??40;
    if(base.hidden||kindOf(key)!=='femaleHeader'||n<count)continue;
    const ids=Array.from({length:n},(_,i)=>pin(key,stripPin('femaleHeader',i)));
    if(!byId.has(ids[0]))getSockets(layout);
    rows.push({key,base,ids});
  }
  return rows;
}

// A carrier sits the same distance inside the header as in a breadboard.
// Keep rise relative to the deck so stacked boards and chassis can move.
function headerRise(row:Point){
  return (row.rise??0)+stripBase(!!row.holes)+stripTop('femaleHeader')-8;
}

export function mountOnHeaders(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0,assist=true):Layout|undefined {
  const kind=kindOf(key);
  if(!isCarrier(kind))return;
  const rows=femaleRows(layout,headerBoards[kind].left.length);
  if(rows.length<2||hasWiredLeads(layout,key))return;
  if(kind==='espCam'&&(layout.parts[key]?.upright||accessory(layout,key,'camMb')))return;
  for(const {left,right,pose} of headerSeats(rows,kind,point,turn,assist)){
    const row=left.base;
    const base=row.holes&&byId.get(row.holes[0])?.part;
    if(base!==(right.base.holes&&byId.get(right.base.holes[0])?.part))continue;
    const placed={...componentValues(layout.parts[key]),...pose,rise:headerRise(row),deck:row.deck};
    const bounds=placementExtent(key,placed);
    if(!insideMat(layout.matSize,bounds,bounds.w,bounds.d))continue;
    const shapes=footprints(key,placed);
    if(Object.entries(layout.parts).some(([id,p])=>{
      if(id===key||p.hidden||id===left.key||id===right.key||id===base||id===row.deck||
        id===row.support||p.host===key||p.reader===key)return false;
      if(p.holes?.some(h=>pose.holes!.includes(h)))return true;
      if(topOf(id,p)<=lift(key,placed)||lift(id,p)>=topOf(key,placed))return false;
      return shapes.some(b=>contactBoxes(id,p).some(c=>overlap(b,{x:c.x,z:c.z,w:c.w,h:c.d})));
    }))continue;
    const parts={...layout.parts,[key]:placed};
    const trial={...layout,parts};
    if(layout.wires.some(w=>[w.a,w.b].some(id=>{
      const s=byId.get(id);
      return s&&(s.part===left.key||s.part===right.key||s.part===base)&&!available(trial,s);
    })))continue;
    if(kind==='espCam')for(const [id,p] of Object.entries(parts)){
      if(p.host===key)parts[id]={...p,x:placed.x,z:placed.z,turn:placed.turn,deck:placed.deck};
      if(p.reader===key)parts[id]={...p,...cardSeat(placed,key),rise:placed.rise};
    }
    return trial;
  }
}

export function pairFemaleHeader(layout:Layout,key:string,kind:HeaderKind){
  const row=layout.parts[key],spec=headerBoards[kind];
  if(!row||row.hidden||kindOf(key)!=='femaleHeader'||(row.pinCount??40)<spec.left.length)return;
  const id=nextId(layout,'femaleHeader');
  const source={...layout,parts:{...layout.parts,[id]:{x:0,z:0,hidden:true,pinCount:row.pinCount??40}}};
  for(const side of [1,-1]){
    const target=worldPoint(row,{x:0,z:side*spec.span*2.54});
    const board=row.holes&&byId.get(row.holes[0])?.part;
    const result=board?mount(source,id,target,board,row.turn??0,false):
      row.support?stackPart(source,id,row.support,target,row.turn):place(source,id,target,row.turn);
    const p=result?.parts[id];
    if(!result||!p||Math.hypot(p.x-target.x,p.z-target.z)>.01||p.deck!==row.deck||p.rise!==row.rise||
       !!p.holes!==!!row.holes)continue;
    getSockets(result);
    return result;
  }
}

function mount(layout:Layout,key:string,point:Point,boardKey:string,turn:number,assist:boolean) {
  const board=layout.parts[boardKey];
  const kind=kindOf(key);
  if(!isMountable(kind)||hasWiredLeads(layout,key)) return;
  if(kind==='espCam'&&(layout.parts[key]?.upright||accessory(layout,key,'camMb')))return;
  const perf=!!perfKind(boardKey);
  const esp=kind==='tbBridge'||isCarrier(kind)||kind==='dfPlayer'||kind==='stepStick';
  const singleRow=kind==='tft'||isStrip(kind)||uprightHeader(kind)||isOled(kind);
  const dip=isLogic(kind);
  if(singleRow||dip||isTransistor(kind)||isBareSensor(kind)){
    if(!perf&&(turn-(board.turn??0))%2!==0)turn=(turn+1)%4;
  }
  // Always straddle the trench. Never discard jumpers to seat a wired module.
  if(esp) {
    if(!perf&&(turn-(board.turn??0))%2===0) turn=(turn+1)%4;
  }
  const pattern=isStrip(kind)?stripPattern.slice(0,layout.parts[key]?.pinCount??40):dip&&perf?logicPattern(kind,true):leadPatterns[kind];
  const offsets=pattern.map(([x,z])=>spin(x,z,turn-(board.turn??0)));
  const pairs=[];
  const grid=grids.get(kindOf(boardKey))!;
  for(const left of grid.values()) {
    if(dip&&!perf&&Math.abs(left.z+offsets.at(-1)!.z*1.27)>.01)continue;
    // Separate strips, never the common power rails.
    if(!perf&&(singleRow||isTransistor(kind)||isBareSensor(kind))&&Math.abs(left.z)>15.241)continue;
    // Reject impossible starting rows before probing all 30/38 positions.
    if(!perf&&esp && Math.abs(left.z+1.27*offsets.at(-1)!.z)>2.541) continue;
    const contacts=offsets.map(({x,z})=>grid.get(coordinate(left,x,z)));
    if(!contacts.every(contact=>contact!==undefined)) continue;
    const right=contacts.at(-1)!;
    if(!perf&&esp && (Math.abs(left.z)>15.241 || Math.abs(right.z)>15.241 || left.z*right.z>=0)) continue;
    const center=worldPoint(board,{x:(left.x+right.x)/2,z:(left.z+right.z)/2});
    const d=Math.hypot(point.x-center.x,point.z-center.z);
    if(d<=((esp||dip&&!perf)&&assist?14:6)) pairs.push({contacts,center,d});
  }
  for(const [i,{contacts,center,d}] of pairs.sort((a,b)=>a.d-b.d).entries()) {
    if(i && (!assist || d>3.7)) break;
    const pins=contacts.map(contact=>pin(boardKey,contact.id));
    const shapes=footprints(key,{...center,turn,pinCount:layout.parts[key]?.pinCount,diode:layout.parts[key]?.diode,resistorWatts:layout.parts[key]?.resistorWatts});
    // No pins through a package already resting on this breadboard.
    if(Object.entries(layout.parts).some(([id,q])=>id!==key&&q.support===boardKey&&
      contactBoxes(id,q).some(b=>shapes.some(shape=>overlap(shape,{x:b.x,z:b.z,w:b.w,h:b.d})))))continue;
    const overlaps=Object.entries(layout.parts).some(([other,p])=>
      key!==other && !p.hidden && p.holes &&
      (p.holes.some(id=>pins.includes(id)) || footprints(other,p).some(otherShape=>
        shapes.some(shape=>overlap(shape,otherShape)))));
    if(overlaps) continue;
    const parts:Layout["parts"]={...layout.parts,[key]:{...componentValues(layout.parts[key]),...center,turn,...(board.deck?{deck:board.deck}:{}),...(board.rise?{rise:board.rise}:{}),holes:pins}};
    if(singleRow){
      const [w,d]=placedBounds(key,parts[key]);
      if(!insideMat(layout.matSize,center,w,d))continue;
    }
    if(kind==='espCam')for(const [id,p] of Object.entries(parts))if(p.host===key)
      parts[id]={...p,...center,turn,deck:board.deck};
    if(kind==='dfPlayer'||kind==='sdModule'||kind==='espCam')for(const [id,p] of Object.entries(parts))if(p.reader===key)
      parts[id]={...p,...cardSeat(parts[key],key)};
    const trial={...layout,parts};
    if(layout.wires.some(w=>[w.a,w.b].some(id=>{
      const socket=byId.get(id);
      return socket?.part===boardKey&&!available(trial,socket);
    })))continue;
    return {...trial,wires:[...layout.wires]};
  }
}

export function fitsLeadChange(layout:Layout,key:string,patch:Pick<Point,'leadBends'|'resistorWatts'|'diode'>) {
  const old=layout.parts[key],p={...old,...patch};
  if(!old||old.holes||!hasLeads(kindOf(key)))return false;
  const boxes=contactBoxes(key,p);
  return Object.entries(layout.parts).every(([other,q])=>{
    if(other===key||q.hidden||q.holes||other===p.deck||other===p.support||
      topOf(other,q)<=lift(key,p)||topOf(key,p)<=lift(other,q))return true;
    const occupied=contactBoxes(other,q);
    return !contactsOverlap(boxes,occupied)||contactsOverlap(contactBoxes(key,old),occupied);
  });
}

// Check a package change in the original holes. Never slide a wired
// device to a nearby row just to accommodate a larger body.
export function fitsDiode(layout:Layout,key:string,diode:Diode) {
  const p=layout.parts[key];
  if(!p||kindOf(key)!=='diode')return false;
  if(leadShape('diode',{diode}).halfWidth<=leadShape('diode',p).halfWidth)return true;
  if(!p.holes)return fitsLeadChange(layout,key,{diode});
  const board=byId.get(p.holes[0])?.part;
  if(!board)return false;
  const next={...layout,parts:{...layout.parts,[key]:{...p,diode}}};
  const trial=mount(next,key,p,board,p.turn??0,false);
  return !!trial&&p.holes.every((id,i)=>trial.parts[key].holes?.[i]===id);
}

export function resizeResistor(layout:Layout,key:string,resistorWatts:ResistorWatts):Layout|undefined {
  const p=layout.parts[key];
  if(!p||kindOf(key)!=='resistor')return;
  const next={...layout,parts:{...layout.parts,[key]:{...p,resistorWatts}}};
  if(resistorWatts<=resistorPackage(p.resistorWatts).watts)return next;
  if(!p.holes)return fitsLeadChange(layout,key,{resistorWatts})?next:undefined;
  const board=byId.get(p.holes[0])?.part;
  if(!board)return;
  const trial=mount(next,key,p,board,p.turn??0,false);
  if(trial&&p.holes.every((id,i)=>trial.parts[key].holes?.[i]===id))return next;
}

function componentValues(part:Point|undefined) {
  return {
    ...(part?.armJoint!==undefined?{armJoint:part.armJoint}:{}),
    ...(part?.massGrams!==undefined?{massGrams:part.massGrams}:{}),
    ...(part?.enableA!==undefined?{enableA:part.enableA}:{}),
    ...(part?.enableB!==undefined?{enableB:part.enableB}:{}),
    ...(part?.regulator!==undefined?{regulator:part.regulator}:{}),
    ...(part?.pinCount?{pinCount:part.pinCount}:{}),
    ...(part?.router?{router:{...part.router}}:{}),
    ...(part?.leadBends?{leadBends:part.leadBends}:{}),
    ...(part?.solder?{solder:part.solder}:{}),
    ...(part?.tilt!==undefined?{tilt:part.tilt}:{}),
    ...(part?.upright?{upright:true}:{}),
    ...(part?.usbDrive?{usbDrive:part.usbDrive,usbInserted:part.usbInserted}:{}),
    ...(part?.pickup?{pickup:part.pickup}:{}),
    ...(part?.usb!==undefined?{usb:part.usb}:{}),
    ...(part?.gpio?{gpio:part.gpio}:{}),
    ...(part?.lcdAddress!==undefined?{lcdAddress:part.lcdAddress}:{}),
    ...(part?.speakerOhms!==undefined?{speakerOhms:part.speakerOhms}:{}),
    ...(part?.motorStop!==undefined?{motorStop:part.motorStop}:{}),
    ...(part?.idlerStop!==undefined?{idlerStop:part.idlerStop}:{}),
    ...(part?.loadPercent!==undefined?{loadPercent:part.loadPercent}:{}),
    ...(part?.chargePercent!==undefined?{chargePercent:part.chargePercent}:{}),
    ...(part?.healthPercent!==undefined?{healthPercent:part.healthPercent}:{}),
    ...(part?.leakPercent!==undefined?{leakPercent:part.leakPercent}:{}),
    ...(part?.capacityMah!==undefined?{capacityMah:part.capacityMah}:{}),
    ...(part?.uf!==undefined?{uf:part.uf}:{}),
    ...(part?.rating!==undefined?{rating:part.rating}:{}),
    ...(part?.sense?{sense:[...part.sense]}:{}),
    ...(part?.soilSeat?{soilSeat:{...part.soilSeat}}:{}),
    ...(part?.cableEnd?{cableEnd:{...part.cableEnd}}:{}),
    ...(part?.cableBends?{cableBends:part.cableBends.map(({x,z})=>({x,z}))}:{}),
    ...(part?.pumpId?{pumpId:part.pumpId}:{}),
    ...(part?.outletId?{outletId:part.outletId}:{}),
    ...(part?.saucerMl!==undefined?{saucerMl:part.saucerMl}:{}),
    ...(part?.waterMl!==undefined?{waterMl:part.waterMl}:{}),
    ...(part?.waterFilm!==undefined?{waterFilm:part.waterFilm}:{}),
    ...(part?.soilMoisture!==undefined?{soilMoisture:part.soilMoisture}:{}),
    ...(part?.probeOffset?{probeOffset:{...part.probeOffset}}:{}),
    ...(part?.probeBends?{probeBends:part.probeBends.map(({x,z})=>({x,z}))}:{}),
    ...(part?.remotePress!==undefined?{remotePress:part.remotePress}:{}),
    ...(part?.gain!==undefined?{gain:part.gain}:{}),
    ...(part?.threshold!==undefined?{threshold:part.threshold}:{}),
    ...(part?.onResistance!==undefined?{onResistance:part.onResistance}:{}),
    ...(part?.diode!==undefined?{diode:part.diode}:{}),
    ...(part?.coil!==undefined?{coil:part.coil}:{}),
    ...(part?.lux!==undefined?{lux:part.lux}:{}),
    ...(part?.cells!==undefined?{cells:part.cells}:{}),
    ...(part?.setpoint!==undefined?{setpoint:part.setpoint}:{}),
    ...(part?.showInput!==undefined?{showInput:part.showInput}:{}),
    ...(part?.activeLow!==undefined?{activeLow:part.activeLow}:{}),
    ...(part?.group?{group:part.group}:{}),
    ...(part?.wiper!==undefined?{wiper:part.wiper}:{}),
    ...(part?.ledColor!==undefined?{ledColor:part.ledColor}:{}),
    ...(part?.resistance!==undefined?{resistance:part.resistance}:{}),
    ...(part?.resistorWatts!==undefined?{resistorWatts:part.resistorWatts}:{}),
  };
}

export const carParts=['chassisTwo','chassisFour','caster','encoderDisc','motorBracket','spacer'] as const;
export function isChassis(key:string) {
  return ['chassisTwo','chassisFour'].includes(kindOf(key));
}
export const deckTop=47;
// The TT gearboxes sit between the plates. Their inner and outer shafts
// share the tyre's 32.5 mm axis. The caster and wheels touch the ground.
export function lift(key:string,p:Point) {
  return (p.rise??0)+baseHeight(key,p);
}
function baseHeight(key:string,p:Point) {
  const kind=kindOf(key);
  if(p.reader)return (p.deck?deckTop:0)+(kindOf(p.reader)==='dfPlayer'?4.48:2.18);
  if(!p.deck)return kind==='ttMotor'&&(p.wheel||p.rearWheel)?21:kind==='spacer'?4.8:0;
  if(kind==='tcrt'&&!p.support)return tcrtSpec.gap;
  if(kind==='ttMotor'||kind==='motorBracket'||kind==='spacer')return 21;
  if(kind==='encoderDisc')return 20.9;
  if(kind==='wheel'||kind==='caster')return 0;
  return deckTop;
}
export function localPoint(origin:Point,at:Point){
  return spin(at.x-origin.x,at.z-origin.z,-(origin.turn??0));
}
// Millimetres above the support plane, excluding the electrical pin tails.
const cases:Partial<Record<Part,number>>={
  scaleBase:scaleKit.baseHeight,scalePan:scaleKit.panSeat+scaleKit.acrylic,
  ...sensorMap(k=>sensors[k].height),
  ...logicMap(()=>6.95),
  irRemote:7.5,keypad:3.3,router:194,waterPump:72,armBase:55,conveyor:belt.height,waterTank:56,waterHose:8,waterBottle:155,basil:177,parcel:54,mega:16,unoWifi:16,uno:16,nano:20,espDev:15,nodeMcu:15,wroomU:15,espCam:16,camMb:13,dfPlayer:14,stepStick:12.2,
  battery:20.5,batteryPair:20.5,batteryTriple:20.5,batteryQuad:20.5,
  lBridge:29,pcaPwm:15,tbBridge:22,tft:24,oled:23,oledSpi:23,relay:18,buck:13,boost:14,driver:12,lcd:17,ttMotor:23,speaker:16,sdModule:4.2,
  wheel:65,sonar:32,servo:38,led:22,rgb:22,button:10,trimmer:19,resistor:13,
  capacitor:20,diode:14,ldr:24,activeBuzzer:18,passiveBuzzer:18,microSd:1
};
export function topOf(key:string,p:Point){
  const kind=kindOf(key);
  if(p.armJoint!==undefined)return 3.3;
  if(kind==='tft'||kind==='tbBridge')return lift(key,p)+dfHeight(p,true)+6;
  if(isStrip(kind))return lift(key,p)+stripBase(!!p.holes)+stripTop(kind);
  if(isChassis(key))return deckTop;
  if((isTransistor(kind)||isBareSensor(kind))&&p.holes)return lift(key,p)+leadTypes[kind].seated+leadTypes[kind].top;
  if(!p.holes&&hasLeads(kind))return lift(key,p)+leadShape(kind,p).top;
  if(kind==='diode'&&p.holes){
    const shape=leadShape('diode',p);
    return lift(key,p)+leadTypes.diode.seated+shape.top-shape.height;
  }
  if(kind==='resistor')return lift(key,p)+(p.holes?11:10)+resistorPackage(p.resistorWatts).diameter/2+.02;
  const height=isBoard(key)?8:kind==='stepStick'&&p.holes?14:isLogic(kind)&&p.holes?11.7:kind==='dhtBlue'&&p.holes?dhtMount.top:kind==='sdModule'&&p.holes?53:
    kind==='espCam'&&p.upright?43:cases[kind]??12;
  return lift(key,p)+height;
}
export function supports(key:string,p:Point){
  return !p.hidden&&!p.holes&&!p.host&&!p.reader&&!p.upright&&
    (kindOf(key)==='conveyor'||kindOf(key)==='waterTank'||isBoard(key)||isHolder(kindOf(key))||['scaleBase','scalePan','loadCell','parcel','uno','unoWifi','mega','nano','espDev','nodeMcu','wroomU','lcd','relay','buck','boost','driver','speaker','ttMotor','sdModule'].includes(kindOf(key)));
}
// A deliberate drop on a top face is mechanical only. Never invent socket connections.
export function stackPart(layout:Layout,key:string,base:string,point:Point,turn=layout.parts[key]?.turn??0):Layout|undefined{
  const item=kindOf(key);
  // The pan fastens to the free end of the bar, even when dropped on the
  // visible lower plate or amplifier instead of the narrow bar itself.
  if(item==='scalePan'||item==='loadCell'||item==='hxAmp'){
    const root=layout.parts[base]?.support;
    if(root&&kindOf(root)==='scaleBase')base=root;
    if(item==='scalePan'&&kindOf(base)==='scaleBase'){
      const bar=Object.keys(layout.parts).find(id=>kindOf(id)==='loadCell'&&layout.parts[id].support===base);
      if(!bar)return;
      base=bar;
    }
  }
  const parent=layout.parts[base],old=layout.parts[key];
  if(kindOf(base)==='waterTank'){
    if(item!=='waterPump'||!parent||parent.hidden||parent.deck||parent.support||
      Object.entries(layout.parts).some(([id,p])=>id!==key&&p.support===base))return;
    // Keep the short lead pair outside the narrow end of the tank.
    if(((parent.turn??0)-turn)%2)turn=old?.support===base?((turn+1)%4):parent.turn??0;
    const pump:Point={...componentValues(old),x:parent.x,z:parent.z,turn,support:base,rise:tankFloor};
    const {x,z,w,d}=placementExtent(key,pump);
    if(!insideMat(layout.matSize,{x,z},w,d))return;
    const boxes=contactBoxes(key,pump);
    if(contactsOverlap(boxes.slice(1),contactBoxes(base,parent)))return;
    if(Object.entries(layout.parts).some(([id,q])=>id!==base&&id!==key&&!q.hidden&&
      contactsOverlap(boxes,contactBoxes(id,q))))return;
    return {...layout,parts:{...layout.parts,[key]:pump}};
  }
  if(holdsBoard(layout,key)||item==='armBase'||item==='waterTank'||item==='waterHose'||item==='conveyor')return;
  if(kindOf(base)==='conveyor'&&parent){
    if(item!=='parcel')return;
    const local=localPoint(parent,point);
    const cross=((parent.turn??0)-turn)%2;
    const end=belt.stop-(cross?11:16),edge=belt.halfWidth-(cross?16:11);
    if(Math.abs(local.x)>belt.axis||Math.abs(local.z)>belt.halfWidth+3)return;
    point=worldPoint(parent,{x:Math.max(-end,Math.min(end,local.x)),z:Math.max(-edge,Math.min(edge,local.z))});
  }
  if(old?.clips)return;
  if(parent?.support&&kindOf(parent.support)==='conveyor'){
    if(item!=='parcel'||kindOf(base)!=='parcel')return;
    // Seat a stack only if the upper footprint clears both rails.
    const deck=layout.parts[parent.support],local=localPoint(deck,point);
    if(!insideBelt(local.x,local.z,turn-(deck.turn??0)))return;
  }
  // A blocked footprint must never turn into a mechanical-only connection.
  if(isBoard(base)&&isMountable(kindOf(key)))return;
  if(!parent||!supports(base,parent)||key===base||isChassis(key)||old?.wheel||old?.rearWheel||
    ['wheel','caster','motorBracket','spacer','encoderDisc','microSd','ovLens','camMb'].includes(kindOf(key))||
    jointIndex(layout,key)>=0)return;
  if(Object.values(layout.parts).some(p=>p.host===key||p.reader===key||p.support===key||
      p.holes&&byId.get(p.holes[0])?.part===key))return;
  const holder=kindOf(base);
  if(holder==='scaleBase'||holder==='loadCell'){
    const seat=holder==='scaleBase'?
      item==='hxAmp'?scaleKit.amplifier:item==='loadCell'?scaleKit.cell:null:
      item==='scalePan'?{x:0,z:-scaleKit.cell.z}:null;
    if(!seat||Object.entries(layout.parts).some(([id,p])=>id!==key&&p.support===base&&kindOf(id)===item))return;
    point=worldPoint(parent,seat);
    turn=((parent.turn??0)+(item==='hxAmp'?scaleKit.amplifier.turn:0))%4;
  }
  const footprint=contactBoxes(base,parent)[0];
  const [w,d]=isStrip(kindOf(key))?placedBounds(key,{...point,pinCount:old?.pinCount,turn}):boundsOf(key,turn);
  if(!insideMat(layout.matSize,point,w,d)||Math.abs(point.x-footprint.x)>footprint.w||
    Math.abs(point.z-footprint.z)>footprint.d)return;
  const p:Point={...componentValues(old),x:point.x,z:point.z,turn,support:base,rise:topOf(base,parent)-(parent.deck?deckTop:0),
    ...(parent.deck?{deck:parent.deck}:{}),...(old?.flipped?{flipped:true}:{})};
  if(!Number.isFinite(p.rise)||(p.rise??0)<=0)return;
  if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return;
  const shape=contactBoxes(key,p);
  if(isProbeKit(kindOf(key))||hasCable(kindOf(key))){
    const a=placementExtent(key,p);
    if(!insideMat(layout.matSize,a,a.w,a.d))return;
  }
  for(const [id,q] of Object.entries(layout.parts)){
    if(id===key||id===base||q.hidden||topOf(id,q)<=lift(key,p)+.001||lift(id,q)>=topOf(key,p)-.001)continue;
    // The bar's rectangular selection area includes its loose wire loom.
    // The amplifier clips beside that loom, outside the metal body.
    if(holder==='scaleBase'&&q.support===base&&
      (item==='hxAmp'&&kindOf(id)==='loadCell'||item==='loadCell'&&kindOf(id)==='hxAmp'))continue;
    if(contactsOverlap(shape,contactBoxes(id,q)))return;
  }
  const parts={...layout.parts,[key]:p};
  if(!soilLinksFit(parts))return;
  return {...layout,parts};
}
// Matching cut and mount positions in scripts/car_parts.py, in mm.
export const casterX=65;
export const spacerSeats=[-1,1].flatMap(x=>[-1,1].flatMap(z=>[
  {x:x*91,z:z*45},{x:x*16,z:z*64},
]));
export function chassisSpec(kind:Part) {
  return kind==='chassisFour'
    ? {motors:[-40,40],motorZ:38.5,well:50.6,slot:119}
    : {motors:[-20],motorZ:35.5,well:47.6,slot:94};
}

export function deckAt(layout:Layout,at:Point) {
  return Object.keys(layout.parts).find(key=>{
    const p=layout.parts[key];
    if(!isChassis(key)||p.hidden)return false;
    const {x,z}=localPoint(p,at),u=Math.abs(x),v=Math.abs(z);
    const kind=kindOf(key),{well}=chassisSpec(kind);
    if(kind==='chassisFour'){
      return u>100 ? ((u-100)/25)**2+(v/75)**2<=1 : v<=(u<=26||u>=98?75:well);
    }
    if(x< -80)return ((x+80)/20)**2+(v/70)**2<=1;
    if(x>80)return ((x-80)/20)**2+(v/well)**2<=1;
    return v<=(x<=-79?70:well);
  });
}
export function fitsDeck(layout:Layout,deck:string,key:string,at:Point){
  if(deckAt(layout,at)!==deck)return false;
  // Match single-part placement, including a small connector overhang.
  const [w,d]=isStrip(kindOf(key))?placedBounds(key,at):boundsOf(key,at.turn);
  for(const dx of [-.82,.82])for(const dz of [-.82,.82]){
    if(deckAt(layout,{x:at.x+w*dx,z:at.z+d*dz})!==deck)return false;
  }
  return true;
}
export function gearSeats(kind:Part) {
  const {motors,motorZ}=chassisSpec(kind);
  return motors.flatMap(x=>[-1,1].map(side=>({
    x,z:side*motorZ,turn:x>0?2:0,side,
  })));
}
function fitted(deck:string,base:Point,part:Part,at:Point,turn:number):Point|undefined {
  const kind=kindOf(deck);
  const seats:Point[]=[];
  if(part==='caster'&&kind==='chassisTwo')seats.push({x:casterX,z:0});
  if(part==='spacer'&&kind==='chassisFour')seats.push(...spacerSeats);
  for(const m of gearSeats(kind)){
    if(part==='ttMotor')seats.push(m);
    if(part==='encoderDisc')seats.push({x:m.x+(m.turn?22:-22),z:m.z-15.2*m.side,turn:m.turn});
    if(part==='motorBracket')for(const s of [-1,1])seats.push({x:m.x,z:m.z+s*10.55,turn:s===1?0:2});
  }
  if(seats.length===0)return ['caster','spacer','wheel','motorBracket','encoderDisc'].includes(part)?undefined:{deck,x:at.x,z:at.z,turn};
  const local=localPoint(base,at);
  const distance=(a:Point)=>Math.hypot(local.x-a.x,local.z-a.z);
  const best=seats.sort((a,b)=>distance(a)-distance(b))[0];
  return {deck,...worldPoint(base,best),turn:((base.turn??0)+(best.turn??0))%4};
}

const slots=['wheel','rearWheel'] as const;
function wheelSeat(motor:Point,slot:typeof slots[number]) {
  const rear=slot==='rearWheel';
  return {...(motor.deck?{deck:motor.deck}:{}),...worldPoint(motor,{x:-22,z:rear?-24.5:24.5}),turn:((motor.turn??0)+(rear?2:0))%4};
}

function cardSeat(module:Point,id:string) {
  if(kindOf(id)==='espCam')return {...(module.rise?{rise:module.rise}:{}),...worldPoint(module,{x:0,z:-15.46}),turn:((module.turn??0)+1)%4,deck:module.deck};
  const player=kindOf(id)==='dfPlayer';
  const slot=player?{x:0,z:5.98}:module.holes?{x:0,z:sdMount.slotY-sdMount.axis}:{x:sdMount.slotX,z:0};
  return {...(module.rise?{rise:module.rise}:{}),...worldPoint(module,slot),turn:((module.turn??0)+(player?3:0))%4,deck:module.deck};
}

export function accessory(layout:Layout,key:string,kind:'camMb'|'ovLens'){
  return Object.keys(layout.parts).find(id=>kindOf(id)===kind&&layout.parts[id].host===key&&!layout.parts[id].hidden);
}
// Install one articulated frame plus four independent, initially unwired SG90 plugs.
// Test the entire kit before committing so a blocked lead never leaves a partial arm.
function installArm(layout:Layout,point:Point,turn:number){
  if(layout.arm||layout.parts.armBase)return;
  const next=placeLoose(layout,'armBase',point,turn,true);
  if(!next)return;
  const base=next.parts.armBase;
  for(let i=0;i<4;i++){
    const id=nextId(next,'servo');
    const plug={...worldPoint(base,armConnector(i)),turn,armJoint:i};
    const box=contactBoxes(id,plug)[0];
    if(!insideMat(layout.matSize,box,box.w,box.d)||Object.entries(next.parts).some(([k,p])=>
      !p.hidden&&contactsOverlap([box],contactBoxes(k,p))))return;
    next.parts[id]=plug;
  }
  next.arm=true;
  return next;
}

export function place(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0,looseOnly=false):Layout|undefined {
  if(kindOf(key)==='armBase')return key==='armBase'?installArm(layout,point,turn):undefined;
  if(layout.parts[key]?.clips)return; // Joined boards move via transformSelection.
  const kind=kindOf(key);
  const parts={...layout.parts};
  const near=(p:Point)=>!p.hidden&&!p.flipped&&Math.abs(localPoint(p,point).x)<=14&&Math.abs(localPoint(p,point).z)<=21;
  const wired=(id:string)=>layout.wires.some(w=>[w.a,w.b].some(s=>byId.get(s)?.part===id));
  if(kind==='camMb'||kind==='ovLens'||kind==='microSd'){
    for(const [id,p] of Object.entries(parts)){
      if(kindOf(id)!=='espCam'||!near(p))continue;
      if(kind==='microSd'){
        if(Object.entries(parts).some(([k,t])=>k!==key&&t.reader===id))return;
        parts[key]={...cardSeat(p,id),reader:id,cardId:parts[key]?.cardId??crypto.randomUUID()};
      }else{
        const existing=accessory(layout,id,kind);
        if(existing&&existing!==key||kind==='camMb'&&(p.holes||wired(id)))return;
        parts[key]={x:p.x,z:p.z,turn:p.turn,host:id,deck:p.deck};
      }
      return {...layout,parts};
    }
  }
  if(kind==='espCam'){
    const attached=Object.keys(parts).filter(k=>parts[k].host===key||parts[k].reader===key);
    const base=Object.keys(parts).find(id=>kindOf(id)==='camMb'&&!parts[id].host&&near(parts[id]));
    if(base){
      if(wired(key)||accessory(layout,key,'camMb')||parts[key]?.flipped)return;
      point=parts[base];turn=point.turn??0;attached.push(base);
    }
    if(attached.some(id=>kindOf(id)==='camMb')&&boardAt(layout,point))return;
    for(const id of attached)delete parts[id];
    const placed=placeLoose({...layout,parts},key,point,turn,looseOnly);
    if(!placed||onHeaders(placed.parts[key])&&attached.some(id=>kindOf(id)==='camMb'))return;
    const at=placed.parts[key];
    for(const id of attached)placed.parts[id]=layout.parts[id].reader?
      {...layout.parts[id],rise:at.rise,...cardSeat(at,key)}:{...layout.parts[id],x:at.x,z:at.z,turn:at.turn,deck:at.deck,host:key};
    return placed;
  }
  const result=placeLoose(layout,key,point,turn,looseOnly);
  if(result&&isBoard(key))for(const [id,p] of Object.entries(result.parts)){
    const h=p.host&&result.parts[p.host];
    if(h)result.parts[id]={...p,x:h.x,z:h.z,turn:h.turn,deck:h.deck};
  }
  return result;
}

function placeLoose(layout:Layout,key:string,point:Point,turn:number,looseOnly:boolean):Layout|undefined {
  if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return;
  const part=kindOf(key);
  const old=layout.parts[key];
  if(holdsBoard(layout,key))return;
  if(!looseOnly&&isCarrier(part)){
    const seated=mountOnHeaders(layout,key,point,turn,false);
    if(seated)return seated;
  }
  const board=boardAt(layout,point);
  if(isMountable(part) && board) return looseOnly?undefined:mount(layout,key,point,board,turn,false);
  const next={...layout.parts};
  const movingDeck=isChassis(key);
  function clear(id:string,at:Point,...skip:(string|undefined)[]) {
    const a=placementExtent(id,at);
    if(!insideMat(layout.matSize,a,a.w,a.d))return false;
    const boxes=contactBoxes(id,at);
    return Object.entries(next).every(([other,p])=>{
      if(other===id||skip.includes(other)||p.hidden||p.holes&&!onHeaders(p))return true;
      if(onHeaders(p)&&p.holes!.some(h=>next[byId.get(h)!.part]?.holes?.some(b=>byId.get(b)?.part===id)))return true;
      if(movingDeck&&p.deck===key)return true;
      if(p.host&&next[p.host]?.holes&&byId.get(next[p.host].holes![0])?.part===id)return true;
      if(p.reader&&next[p.reader]?.holes&&byId.get(next[p.reader].holes![0])?.part===id)return true;
      if(at.deck===other)return true;
      if(at.deck&&p.deck===at.deck) {
        const bottom=lift(id,at)<deckTop;
        if(bottom!==(lift(other,p)<deckTop))return true;
        if(bottom && kindOf(id)!==kindOf(other))return true;
      }
      return !contactsOverlap(boxes,contactBoxes(other,p));
    });
  }
  // A card points contacts-first into the open end of the reader.
  const inserted=Object.keys(next).find(k=>next[k].reader===key);
  if(part==='microSd') {
    for(const [reader,base] of Object.entries(next)){
      if(!['dfPlayer','sdModule'].includes(kindOf(reader))||base.hidden)continue;
      const local=localPoint(base,point);
      if(kindOf(reader)==='dfPlayer'?Math.abs(local.x)>11||local.z< -9||local.z>18:
        base.holes?Math.abs(local.x)>12||Math.abs(local.z)>4:
        local.x< -30||local.x>9||Math.abs(local.z)>13)continue;
      if(Object.entries(next).some(([id,p])=>p.reader===reader&&id!==key))return;
      const seat=cardSeat(base,reader);
      if(!clear(key,seat,reader,base.holes&&byId.get(base.holes[0])?.part))return;
      next[key]={...seat,reader,cardId:old?.cardId??crypto.randomUUID(),group:old?.group};
      return {...layout,parts:next};
    }
  }
  if(part==='wheel'){
    for(const [id,p] of Object.entries(next))for(const slot of slots)if(p[slot]===key){
      const detached={...p};
      delete detached[slot];
      next[id]=detached;
    }
    const candidates=Object.entries(next).filter(([id,p])=>kindOf(id)==='ttMotor'&&!p.hidden)
      .flatMap(([id,p])=>slots.filter(slot=>!p[slot]).map(slot=>{
        const at=wheelSeat(p,slot);
        return {id,p,at,slot,d:Math.hypot(at.x-point.x,at.z-point.z)};
      })).sort((a,b)=>a.d-b.d);
    for(const {id,p,at,slot,d} of candidates)if(d<=32&&(!p.deck||
      Math.abs(localPoint(next[p.deck],at).z)>chassisSpec(kindOf(p.deck)).well)&&clear(key,at,id)){
      next[id]={...p,[slot]:key};
      next[key]=at;
      return {...layout,parts:next};
    }
  }
  const frame=movingDeck?undefined:deckAt(layout,point);
  if(frame&&(part==='armBase'||old?.armJoint!==undefined||part==='conveyor'||part==='waterTank'||part==='waterHose'||part==='waterPump'))return;
  const position=frame?fitted(frame,next[frame],part,point,turn):{x:point.x,z:point.z,turn};
  if(!position)return;
  const moved:Point={...componentValues(old),...position,...(old?.flipped?{flipped:true}:{})};
  if(frame&&lift(key,moved)===deckTop&&!fitsDeck(layout,frame,key,moved))return;
  if(!clear(key,moved,old?.wheel,old?.rearWheel,inserted))return;
  if(part==='microSd')moved.cardId=old?.cardId??crypto.randomUUID();
  if(inserted){
    const at=cardSeat(moved,key);
    if(!clear(inserted,at,key))return;
    next[inserted]={...next[inserted],rise:moved.rise,...at};
  }
  next[key]=moved;
  for(const slot of slots){
    const attached=old?.[slot];
    if(!attached)continue;
    const seat=wheelSeat(moved,slot);
    if(!clear(attached,seat,key,old.wheel,old.rearWheel))return;
    next[attached]=seat;
    next[key][slot]=attached;
  }
  if(movingDeck && old && !old.hidden){
    const delta=turn-(old.turn??0);
    const move=(p:Point)=>worldPoint({...point,turn:delta},{x:p.x-old.x,z:p.z-old.z});
    for(const [id,p] of Object.entries(next))if(p.deck===key){
      const at={...p,...move(p),turn:((p.turn??0)+delta+4)%4};
      if(!clear(id,at,...Object.keys(next).filter(k=>next[k].deck===key)))return;
      next[id]=at;
    }
    const wires=layout.wires.map(w=>w.bends&&[w.a,w.b].every(id=>next[byId.get(id)!.part]?.deck===key)?
      {...w,bends:w.bends.map(move)}:w);
    return {...layout,parts:next,wires};
  }
  if(isBoard(part) && old) for(const k in next) {
    const p=next[k];
    if(p.holes && byId.get(p.holes[0])?.part===key) {
      const delta=turn-(old.turn??0);
      const offset=spin(p.x-old.x,p.z-old.z,delta);
      next[k]={...p,deck:moved.deck,rise:moved.rise,x:point.x+offset.x,z:point.z+offset.z,turn:((p.turn??0)+delta+4)%4};
    }
  }
  if(isBoard(part)){
    // A second tier follows the same breadboard through moves and rotations.
    for(const [id,p] of Object.entries(next))if(onHeaders(p)){
      const row=next[byId.get(p.holes![0])!.part];
      if(!row.holes||byId.get(row.holes[0])?.part!==key)continue;
      const delta=turn-(old.turn??0);
      const offset=spin(p.x-old.x,p.z-old.z,delta);
      next[id]={...p,x:point.x+offset.x,z:point.z+offset.z,turn:((p.turn??0)+delta+4)%4,
        rise:headerRise(row),deck:row.deck};
    }
    for(const [id,p] of Object.entries(next))if(p.reader&&next[p.reader]?.holes)
      next[id]={...p,...cardSeat(next[p.reader],p.reader),rise:next[p.reader].rise};
  }
  if(!soilLinksFit(next))return;
  return {...layout,parts:next,wires:[...layout.wires]};
}

// A small pointer overshoot should settle against the edge instead of
// sending the part back to the start of the drag. Never slide a lead to
// another socket or move an attachment to another support.
export function placeNear(layout:Layout,key:string,point:Point){
  const exact=place(layout,key,point);
  const kind=kindOf(key);
  if(exact || (isMountable(kind)&&boardAt(layout,point)) || kind==='microSd'||kind==='wheel')return exact;
  const deck=deckAt(layout,point);
  const moving=contactBoxes(key,{...layout.parts[key],...point});
  const candidates:Point[]=[];
  for(const [id,p] of Object.entries(layout.parts)){
    if(id===key||id===deck||p.hidden||p.holes||p.deck===key)continue;
    for(const b of contactBoxes(id,p))for(const a of moving){
      if(!intersects(a,b))continue;
      const dx=a.x-b.x,dz=a.z-b.z;
      const x=a.w+b.w+contactGap-Math.abs(dx),z=a.d+b.d+contactGap-Math.abs(dz);
      if(x<=4)candidates.push({x:Math.sign(dx)*x,z:0});
      if(z<=4)candidates.push({x:0,z:Math.sign(dz)*z});
    }
  }
  candidates.sort((a,b)=>Math.abs(a.x+a.z)-Math.abs(b.x+b.z));
  for(const shift of candidates){
    const at={x:point.x+shift.x,z:point.z+shift.z};
    if(deckAt(layout,at)!==deck)continue;
    const result=place(layout,key,at,layout.parts[key]?.turn??0,true);
    if(result)return result;
  }
}

export function snapMount(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0) {
  const kind=kindOf(key);
  if(!isMountable(kind)||holdsBoard(layout,key)) return;
  if(isCarrier(kind)){
    const seated=mountOnHeaders(layout,key,point,turn,true);
    if(seated)return seated;
  }
  const board=boardAt(layout,point);
  if(board) return mount(layout,key,point,board,turn,true);
}

// Map the arrow to the closest grid axis in the current camera view.
export function nudgePart(layout:Layout,key:string,arrow:string,azimuth=0):Layout|undefined {
  const p=layout.parts[key];
  const direction=['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].indexOf(arrow);
  if(!p || p.hidden || direction<0) return;
  const step=spin(1,0,direction-Math.round(azimuth/(Math.PI/2)));
  if(key==='armBase')return transformSelection(layout,[key],step.x*2.54,step.z*2.54);
  if(holdsBoard(layout,key))return;
  if(onHeaders(p)){
    const target={x:p.x+step.x*2.54,z:p.z+step.z*2.54};
    const next=mountOnHeaders(layout,key,target,p.turn??0,false);
    if(next&&Math.hypot(next.parts[key].x-target.x,next.parts[key].z-target.z)<.01)return next;
    return;
  }
  if(p.holes) {
    const leads=p.holes.map(id=>byId.get(id)!);
    const boardKey=leads[0].part;
    const board=layout.parts[boardKey];
    const local=spin(step.x,step.z,-(board.turn??0));
    // Skip the centre trench, but never skip a pair blocked by a part or plug.
    for(let i=1;i<=5;i++) {
      const grid=grids.get(kindOf(boardKey))!;
      const shifted=leads.map(s=>grid.get(coordinate(s,local.x*i,local.z*i)));
      if(!shifted.every(contact=>contact!==undefined)) continue;
      const a=shifted[0],b=shifted.at(-1)!;
      const center=worldPoint(board,{x:(a.x+b.x)/2,z:(a.z+b.z)/2});
      return mount(layout,key,center,boardKey,p.turn??0,false);
    }
    return;
  }
  const point={x:p.x+step.x*2.54,z:p.z+step.z*2.54};
  const moved=(p.support&&stackPart(layout,key,p.support,point))||place(layout,key,point);
  if(moved && moved.wires.length!==layout.wires.length)return;
  const kind=kindOf(key);
  if(!isMountable(kind)||moved?.parts[key].holes) return moved;
  // Offer insertion one grid step ahead for thin free leads. The assist is
  // keyboard-only and doesn't enlarge their actual collision footprint.
  const reach=hasLeads(kind)?2.54+1.27:1;
  const approach=contactBoxes(key,{...p,...point}).map(b=>({...b,w:b.w+Math.abs(step.x)*reach,d:b.d+Math.abs(step.z)*reach}));
  for(const [id,board] of Object.entries(layout.parts)) {
    if(!isBoard(id) || board.hidden) continue;
    const [bw,bh]=boundsOf(id,board.turn);
    const x=point.x-board.x,z=point.z-board.z;
    if(!contactsOverlap(approach,contactBoxes(id,board)) || x*step.x+z*step.z>=0) continue;
    if(Math.abs(step.x?z:x)>(step.x?bh:bw)) continue;
    const edge={x:step.x?board.x-step.x*(bw-4):point.x,z:step.z?board.z-step.z*(bh-4):point.z};
    if(hasWiredLeads(layout,key))return;
    const seated=mount(layout,key,edge,id,p.turn??0,false);
    if(seated) return seated.wires.length===layout.wires.length?seated:undefined;
  }
  return moved;
}

export function rotatePart(layout:Layout,key:string,step=1) {
  if(key==='armBase')return transformSelection(layout,[key],0,0,step);
  const p=layout.parts[key];
  if(holdsBoard(layout,key))return;
  if(onHeaders(p))return mountOnHeaders(layout,key,p,((p.turn??0)+2)%4,false);
  const turn=((p.turn??0)+step+4)%4;
  if(p.holes && !perfKind(byId.get(p.holes[0])?.part??"") && (kindOf(key)==='tft'||kindOf(key)==='tbBridge'||isStrip(kindOf(key))||isLogic(kindOf(key))||isTransistor(kindOf(key))||isBareSensor(kindOf(key))||isCarrier(kindOf(key))||kindOf(key)==='stepStick'||kindOf(key)==='dfPlayer'||uprightHeader(kindOf(key))||isOled(kindOf(key)))) return snapMount(layout,key,p,((p.turn??0)+2)%4);
  if(p.holes) return snapMount(layout,key,p,turn);
  return p.support?stackPart(layout,key,p.support,p,turn):place(layout,key,p,turn);
}

export function net(id:string) {
  const rail=/^(BB[HF]\d*) ([TB][+-])\d+$/.exec(id);
  if(rail) return rail[1]+' '+rail[2];
  const match=/^(BB[HF]?\d*) ([A-J])(\d+)$/.exec(id);
  if(!match) return id;
  return match[1]+(match[2]<'F'?'upper':'lower')+match[3];
}

export function removePart(layout:Layout,key:string):Layout {
  const next={...separateBreadboard(layout,key).parts};
  const removed=new Set([key]);
  if(key==='armBase'||next[key]?.armJoint!==undefined){
    removed.add('armBase');
    for(const joint of mountedServos(layout))removed.add(joint);
  }
  // Removing the acrylic keeps every detachable part and electrical link.
  if(isChassis(key))for(const [id,p] of Object.entries(next))if(p.deck===key){
    next[id]={...p};delete next[id].deck;
  }
  // A breadboard and the parts seated in it move and undo as a group.
  for(const [id,p] of Object.entries(next)) {
    if(p.host===key||p.host&&removed.has(p.host))removed.add(id);
    if(p.reader===key){next[id]={...next[id]};delete next[id].reader;delete next[id].rise;}
    if(p.holes && byId.get(p.holes[0])?.part===key) removed.add(id);
    for(const slot of slots)if(p[slot]===key){next[id]={...p};delete next[id][slot];}
  }
  for(const [id,p] of Object.entries(next))if(onHeaders(p)&&p.holes!.some(h=>removed.has(byId.get(h)!.part)))removed.add(id);
  for(const [id,p] of Object.entries(next))if(p.host&&removed.has(p.host))removed.add(id);
  for(const [id,p] of Object.entries(next))if(p.host&&removed.has(p.host))removed.add(id);
  for(const [id,p] of Object.entries(next))if(p.reader&&removed.has(p.reader)){
    next[id]={...p};delete next[id].reader;delete next[id].rise;
  }
  for(const [id,p] of Object.entries(next)){
    if(p.pumpId&&removed.has(p.pumpId)){next[id]={...p};delete next[id].pumpId;}
    if(p.outletId&&removed.has(p.outletId)){next[id]={...next[id]};delete next[id].outletId;}
  }
  for(const [id,p] of Object.entries(next))if(p.soilSeat&&removed.has(p.soilSeat.pot)){
    // Lower the fork into the vacated footprint without moving the controller.
    const at=localPoint(p,next[p.soilSeat.pot]);
    const head=probeParts('soilProbe',{});
    next[id]={...p,probeOffset:{x:at.x-head.x,z:at.z-head.z-26}};
    delete next[id].soilSeat;
  }
  for(const [id,p] of Object.entries(next))if(p.pickup&&removed.has(p.pickup.board)){
    next[id]={...p};delete next[id].pickup;
  }
  // Settle stacks after deleting a support, keeping their relative order.
  const settled=new Set(removed);
  for(const [id,p] of Object.entries(next).sort((a,b)=>(a[1].rise??0)-(b[1].rise??0))){
    if(!p.support||!settled.has(p.support))continue;
    const lower=removed.has(p.support)?next[p.support]?.support:p.support;
    const q={...p};
    if(lower&&!removed.has(lower)){
      q.support=lower;q.rise=topOf(lower,next[lower])-(q.deck?deckTop:0);
    }else{delete q.support;delete q.rise;}
    next[id]=q;settled.add(id);
  }
  for(const [id,p] of Object.entries(next))if(p.holes&&p.rise){
    const board=byId.get(p.holes[0])?.part;
    if(board&&settled.has(board))next[id]={...p,rise:next[board]?.rise};
  }
  for(const [id,p] of Object.entries(next))if(onHeaders(p)){
    const row=next[byId.get(p.holes![0])!.part];
    if(p.rise!==headerRise(row))next[id]={...p,rise:headerRise(row)};
  }
  for(const [id,p] of Object.entries(next))if(p.reader&&p.rise!==next[p.reader]?.rise)
    next[id]={...p,rise:next[p.reader]?.rise};
  for(const id of removed) {
    if(parts.includes(id as Part)) next[id]={x:0,z:0,hidden:true};
    else delete next[id];
  }
  const wires=layout.wires.filter(w=>[w.a,w.b].every(id=>!removed.has(byId.get(id)!.part)));
  const result={...layout,parts:next,wires};
  if(removed.has('armBase')||jointIndex(layout,key)>=0)delete result.arm;
  return result;
}

export function cameraKit():Layout {
  let layout=emptyBench();
  for(const key of ['espCam','camMb','ovLens']){
    const next=place(layout,key,{x:0,z:0});
    if(!next)throw new Error('Could not assemble ESP32-CAM');
    layout=next;
  }
  return layout;
}

export function gestureLcdKit():Layout {
  // The USB programmer occupies both headers. Power the exposed module and
  // display from the same regulated supply so the jumpers can be connected.
  const layout=emptyBench();
  layout.parts.espCam={x:0,z:-24,tilt:90};
  layout.parts.ovLens={x:0,z:-24,host:'espCam'};
  layout.parts.batteryPair={x:-102,z:0};
  layout.parts.buck={x:-58,z:0,turn:2,setpoint:5};
  layout.parts.breadboard={x:0,z:25};
  layout.parts.lcd={x:82,z:0};
  layout.wires=[
    {a:'PAIR +',b:'BUCK IN+',color:colors.Red},
    {a:'PAIR −',b:'BUCK IN−',color:colors.Black},
    {a:'BUCK OUT+',b:'BB D7',color:colors.Red},
    {a:'BUCK OUT−',b:'BB D4',color:colors.Black},
    {a:'CAM GND1',b:'BB A4',color:colors.Black},
    {a:'CAM 5V',b:'BB A7',color:colors.Red},
    {a:'LCD GND',b:'BB B4',color:colors.Black},
    {a:'LCD VCC',b:'BB B7',color:colors.Red},
    {a:'CAM D13',b:'LCD SDA',color:colors.Green},
    {a:'CAM D14',b:'LCD SCL',color:colors.Yellow},
  ];
  return layout;
}

export function emptyBench():Layout {
  return {parts:Object.fromEntries(parts.map(key=>[key,{x:0,z:0,hidden:true}])),wires:[]};
}

export function parseBench(value:unknown):Layout {
  const invalid=()=>{throw new Error('The project contains an invalid circuit layout.');};
  let saved=value as Layout;
  try {
    if(!saved || !saved.parts || Array.isArray(saved.parts) || typeof saved.parts!=='object' || !Array.isArray(saved.wires)) return invalid();
    // Give a saved fixed-base arm an editable mount at its original position.
    if(saved.arm===true&&!saved.parts.armBase&&armKeys.every(k=>saved.parts[k]&&!saved.parts[k].hidden)){
      saved={...saved,parts:{...saved.parts,armBase:{...pedestal}}};
      armKeys.forEach((key,armJoint)=>{saved.parts[key]={...saved.parts[key],armJoint}});
    }
    // Older projects sometimes include unused, hidden controller placeholders.
    const obsolete=Object.keys(saved.parts).filter(id=>/^nodeWifi\d*$/.test(id)&&saved.parts[id]?.hidden===true);
    if(obsolete.length){
      saved={...saved,parts:{...saved.parts}};
      for(const id of obsolete)delete saved.parts[id];
    }
    if(saved.matSize!==undefined&&!matOptions.includes(saved.matSize))return invalid();
    if(saved.physics!==undefined){
      const env=saved.physics;
      if(!env||typeof env!=='object'||Array.isArray(env))return invalid();
      for(const [name,value] of Object.entries(env)){
        if(name==='room'){if(!validRoom(env.room!))return invalid();}
        else if(name==='trackDesign'){if(!validTrack(env.trackDesign!,saved.matSize))return invalid();}
        else if(['losses','variation','bounce','sonar','lineTrack'].includes(name)){if(typeof value!=='boolean')return invalid();}
        else if(!['light','grip','payload','traction'].includes(name)||typeof value!=='number'||!Number.isFinite(value)||value<0||
          value>(name==='light'?100000:name==='payload'?500:100))return invalid();
      }
    }
    if([saved,...saved.wires].some(item=>item.flat!==undefined && typeof item.flat!=='boolean')) return invalid();
    if(parts.some(k=>!saved.parts[k]) || Object.keys(saved.parts).some(k=>!((isLogic(kindOf(k))||isTransistor(kindOf(k))||isSensor(kindOf(k)))&&/^(?:[2-9]|[1-9]\d+)?$/.test(k.slice(kindOf(k).length)))&&!/^(perf(?:Green|Brown)[SML]|scaleBase|scalePan|lBridge|tbBridge|tft|pcaPwm|maleHeader|femaleHeader|irRemote|keypad|router|armBase|conveyor|waterTank|waterHose|waterPump|waterBottle|basil|parcel|stepStick|dfPlayer|speaker|sdModule|microSd|chassisTwo|chassisFour|caster|encoderDisc|motorBracket|spacer|nano|espDev|espCam|ovLens|camMb|nodeMcu|wroomU|driver|ttMotor|wheel|capacitor|diode|ldr|battery|batteryPair|batteryTriple|batteryQuad|buck|boost|relay|trimmer|activeBuzzer|passiveBuzzer|button|rgb|sonar|servo|oled|oledSpi|lcd|unoWifi|uno|mega|breadboard|halfboard|fullboard|led|resistor)([2-9]|[1-9]\d+)?$/.test(k))) return invalid();

    const attached=new Set<string>();
    const pumpOutlets=new Set<string>(),tankPumps=new Set<string>();
    const cards=new Set<string>();
    for(const key in saved.parts) {
      const p=saved.parts[key];
      const kind=kindOf(key);
      if(kind==='armBase'&&(key!=='armBase'||!saved.arm||p.hidden||p.deck||p.support||p.flipped||p.holes))return invalid();
      if(p.armJoint!==undefined&&(kind!=='servo'||!saved.parts.armBase||p.hidden||p.deck||p.support||p.holes||
        !Number.isInteger(p.armJoint)||p.armJoint<0||p.armJoint>3))return invalid();
      if(!validCable(kind,p))return invalid();
      if(p.saucerMl!==undefined&&(kind!=='basil'||!Number.isInteger(p.saucerMl)||
        p.saucerMl<0||p.saucerMl>saucerCapacity))return invalid();
      if(p.waterMl!==undefined&&(!['waterBottle','waterTank'].includes(kind)||!Number.isInteger(p.waterMl)||
        p.waterMl<0||p.waterMl>(kind==='waterTank'?tankCapacity:bottleCapacity)))return invalid();
      for(const link of [p.pumpId,p.outletId])if(link!==undefined&&
        (kind!=='waterHose'||typeof link!=='string'||!Object.hasOwn(saved.parts,link)||saved.parts[link]?.hidden))return invalid();
      if(p.pumpId){
        if(kindOf(p.pumpId)!=='waterPump'||pumpOutlets.has(p.pumpId))return invalid();
        pumpOutlets.add(p.pumpId);
      }
      if(p.outletId&&!['basil','soilProbe','rainPlate','waterTank'].includes(kindOf(p.outletId)))return invalid();
      if(kind==='conveyor'&&(p.support||p.deck||p.flipped))return invalid();
      if(p.massGrams!==undefined&&(kind!=='parcel'||!Number.isInteger(p.massGrams)||p.massGrams<1||p.massGrams>5000))return invalid();
      if([p.regulator,p.enableA,p.enableB].some(v=>v!==undefined&&(kind!=='lBridge'||typeof v!=='boolean')))return invalid();
      if(p.pinCount!==undefined&&(!isStrip(kind)||!Number.isInteger(p.pinCount)||p.pinCount<1||p.pinCount>40))return invalid();
      if(p.solder!==undefined){
        const perf=perfKind(key);
        if(!perf||!validSolder(perfSpecs[perf],p.solder))return invalid();
      }
      if(p.support!==undefined||p.rise!==undefined&&!p.holes&&!p.reader){
        const parent=p.support&&saved.parts[p.support];
        if(typeof p.support!=='string'||!parent||!supports(p.support,parent)||parent.deck!==p.deck||
          p.hidden||p.host||p.holes||p.reader||!Number.isFinite(p.rise)||(p.rise??0)<=0||
          (kindOf(p.support)==='waterTank'?
            kind!=='waterPump'||tankPumps.has(p.support)||parent.x!==p.x||parent.z!==p.z||p.rise!==tankFloor:
            Math.abs(p.rise!+(p.deck?deckTop:0)-topOf(p.support,parent))>.01))return invalid();
        if(kindOf(p.support)==='conveyor'){
          const at=localPoint(parent,p);
          if(kind!=='parcel'||!insideBelt(at.x,at.z,(p.turn??0)-(parent.turn??0)))return invalid();
        }
        if(kindOf(p.support)==='waterTank')tankPumps.add(p.support);
      }
      if(p.tilt!==undefined&&(kind!=='espCam'||!Number.isFinite(p.tilt)||p.tilt<0||p.tilt>90))return invalid();
      if(p.upright!==undefined&&(kind!=='espCam'||typeof p.upright!=='boolean'||p.upright&&(p.holes||p.flipped)))return invalid();
      if(p.host!==undefined){
        if(typeof p.host!=='string'||kindOf(p.host)!=='espCam'||!['camMb','ovLens'].includes(kind))return invalid();
        const parent=saved.parts[p.host],slot=p.host+':'+kind;
        if(!parent||parent.hidden||parent.flipped||p.hidden||attached.has(slot)||kind==='camMb'&&parent.holes||
          p.deck!==parent.deck||Math.hypot(p.x-parent.x,p.z-parent.z)>.01||(p.turn??0)!==(parent.turn??0))return invalid();
        attached.add(slot);
      }
      if(p.pickup!==undefined&&(kind!=='encoderDisc'||!p.pickup||typeof p.pickup.board!=='string'||!/^(unoWifi|uno|nano|mega)\d*$/.test(p.pickup.board)||!saved.parts[p.pickup.board]||saved.parts[p.pickup.board].hidden||![2,3].includes(p.pickup.pin)))return invalid();
      if(p.usbDrive!==undefined||p.usbInserted!==undefined){
        if(kind!=='dfPlayer'||typeof p.usbInserted!=='boolean'||typeof p.usbDrive!=='string'||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(p.usbDrive)||cards.has(p.usbDrive))return invalid();
        cards.add(p.usbDrive);
      }
      if(kind==='microSd'){
        if(typeof p.cardId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(p.cardId)||cards.has(p.cardId))return invalid();
        cards.add(p.cardId);
        if(p.reader!==undefined){
          if(typeof p.reader!=='string'||!['dfPlayer','sdModule','espCam'].includes(kindOf(p.reader))||attached.has(p.reader))return invalid();
          const base=saved.parts[p.reader];
        if(p.rise!==base?.rise)return invalid();
          if(!base||base.hidden||p.hidden||base.flipped&&kindOf(p.reader)==='espCam')return invalid();
          const seat=cardSeat(base,p.reader);
          if(p.deck!==seat.deck||p.turn!==seat.turn||Math.hypot(seat.x-p.x,seat.z-p.z)>.01)return invalid();
          attached.add(p.reader);
        }
      }else if(p.cardId!==undefined||p.reader!==undefined)return invalid();
      if(p.chargePercent!==undefined&&(!isHolder(kind)||!Number.isFinite(p.chargePercent)||p.chargePercent<0||p.chargePercent>100))return invalid();
      if(p.group!==undefined&&(typeof p.group!=='string'||!/^group[1-9][0-9]{0,7}$/.test(p.group)))return invalid();
      if(p.clips!==undefined){
        if(!Array.isArray(p.clips)||!p.clips.length||p.clips.length>4||new Set(p.clips).size!==p.clips.length)return invalid();
        for(const id of p.clips){
          const q=saved.parts[id];
          if(typeof id!=='string'||!q||!Array.isArray(q.clips)||!q.clips.includes(key)||!matchingEdge(key,p,id,q))return invalid();
        }
      }
      if(p.deck!==undefined&&(typeof p.deck!=='string'||!isChassis(p.deck)||isChassis(key)||
        !saved.parts[p.deck]||saved.parts[p.deck].hidden||p.hidden))return invalid();
      if(isCarrier(kind)?!validSettings(kind,p):p.gpio!==undefined||(p.usb!==undefined&&(kind!=='unoWifi'&&kind!=='uno'&&kind!=='mega'||typeof p.usb!=='boolean'))) return invalid();
      for(const slot of slots){
        const id=p[slot];
        if(id===undefined)continue;
        if(kind!=='ttMotor'||p.hidden||typeof id!=='string'||kindOf(id)!=='wheel'||attached.has(id))return invalid();
        const seat=wheelSeat(p,slot),wheel=saved.parts[id];
        if(!wheel||wheel.hidden||wheel.turn!==seat.turn||Math.hypot(wheel.x-seat.x,wheel.z-seat.z)>.01)return invalid();
        attached.add(id);
      }
      if(p.uf!==undefined && (kind!=='capacitor'||!Number.isFinite(p.uf)||p.uf<.1||p.uf>100000)) return invalid();
      if(p.rating!==undefined && (kind!=='capacitor'||!capacitorRatings.includes(p.rating))) return invalid();
      if(p.router!==undefined&&(kind!=='router'||!validRouter(p.router)))return invalid();
      if(!validSensor(kind,p)||!validTransistorSettings(kind,p))return invalid();
      if(p.soilSeat){
        const pot=saved.parts[p.soilSeat.pot];
        if(!pot||kindOf(p.soilSeat.pot)!=='basil'||pot.hidden||p.hidden||pot.deck!==p.deck)return invalid();
      }
      if(p.diode!==undefined && (kind!=='diode'||typeof p.diode!=='string'||!Object.hasOwn(diodeProfiles,p.diode))) return invalid();
      if(p.lcdAddress!==undefined && (kind==='pcaPwm'?(!Number.isInteger(p.lcdAddress)||p.lcdAddress<64||p.lcdAddress>127):kind==='oled'?![60,61].includes(p.lcdAddress):kind!=='lcd'||![0x27,0x3f].includes(p.lcdAddress)))return invalid();
      if(p.speakerOhms!==undefined&&(kind!=='speaker'||![4,8,16].includes(p.speakerOhms)))return invalid();
      for(const stop of [p.motorStop,p.idlerStop])if(stop!==undefined&&(kind!=='conveyor'||typeof stop!=='boolean'))return invalid();
      if(p.loadPercent!==undefined && ((kind!=='servo'&&kind!=='ttMotor'&&kind!=='conveyor')||!Number.isInteger(p.loadPercent)||p.loadPercent<0||p.loadPercent>100))return invalid();
      if(p.healthPercent!==undefined&&(!isHolder(kind)||!Number.isInteger(p.healthPercent)||p.healthPercent<40||p.healthPercent>100))return invalid();
      if(p.leakPercent!==undefined&&(kind!=='waterHose'||!Number.isInteger(p.leakPercent)||p.leakPercent<0||p.leakPercent>100))return invalid();
      if(p.capacityMah!==undefined && (!isHolder(kind)||!Number.isInteger(p.capacityMah)||p.capacityMah<100||p.capacityMah>5000))return invalid();
      if(p.coil!==undefined && (kind!=='relay'||![5,12].includes(p.coil))) return invalid();
      if(p.lux!==undefined && (kind!=='ldr'||!Number.isFinite(p.lux)||p.lux<0||p.lux>100000)) return invalid();
      if(p.cells!==undefined && (!isHolder(kind)||!Number.isInteger(p.cells)||p.cells<0||p.cells>holderSlots[kind])) return invalid();
      if(p.setpoint!==undefined && (!Number.isFinite(p.setpoint)||(kind==='boost'?
        p.setpoint<boostSpec.min||p.setpoint>boostSpec.max:kind!=='buck'||p.setpoint<1.2||p.setpoint>37))) return invalid();
      if(p.showInput!==undefined && (kind!=='buck'||typeof p.showInput!=='boolean')) return invalid();
      if(p.activeLow!==undefined && (kind!=='relay'||typeof p.activeLow!=='boolean')) return invalid();
      if(p.wiper!==undefined && (!['trimmer','stepStick'].includes(kind)||!Number.isFinite(p.wiper)||p.wiper<0||p.wiper>100)) return invalid();
      if(p.ledColor!==undefined && (kindOf(key)!=='led' || !Object.hasOwn(ledProfiles,p.ledColor))) return invalid();
      if(p.resistance!==undefined && (kindOf(key)!=='resistor' || !resistanceBands(p.resistance))) return invalid();
      if(p.resistorWatts!==undefined && (kind!=='resistor'||!resistorPackages.some(r=>r.watts===p.resistorWatts)))return invalid();
      if(p.leadBends!==undefined&&(!hasLeads(kind)||!Array.isArray(p.leadBends)||
        p.leadBends.length!==leadTypes[kind].pins.length||p.leadBends.some(a=>!Number.isFinite(a)||a<0||a>90)))return invalid();
      if(p.flipped!==undefined && (typeof p.flipped!=='boolean' || (kind!=='lcd' && kind!=='tcrt' && (!isCarrier(kind)||p.holes)))) return invalid();
      if(p.turn!==undefined && ![0,1,2,3].includes(p.turn)) return invalid();
      if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||(p.holes!==undefined && (!Array.isArray(p.holes) || !isMountable(kindOf(key)) || p.holes.length!==(p.pinCount??leadPatterns[kindOf(key) as keyof typeof leadPatterns].length) || new Set(p.holes).size!==p.holes.length))) return invalid();
    }
    const valid=new Set(getSockets(saved).map(s=>s.id));
    const occupiedPads=new Set<string>();
    for(const [key,p] of Object.entries(saved.parts)) {
      if(!p.holes) continue;
      const board=byId.get(p.holes[0])?.part;
      if(onHeaders(p)){
        const kind=kindOf(key);
        if(!isCarrier(kind)||p.hidden||p.upright||p.flipped||p.holes.some(h=>!valid.has(h)||occupiedPads.has(h)))return invalid();
        const rows=femaleRows(saved,headerBoards[kind].left.length);
        const match=headerSeats(rows,kind,p,p.turn??0,false).some(({left,right,pose,d})=>
          d<.01&&pose.turn===(p.turn??0)&&p.rise===headerRise(left.base)&&p.deck===left.base.deck&&
          (left.base.holes&&byId.get(left.base.holes[0])?.part)===(right.base.holes&&byId.get(right.base.holes[0])?.part)&&
          pose.holes!.every((h,i)=>p.holes![i]===h));
        if(!match)return invalid();
        for(const h of p.holes)occupiedPads.add(h);
        continue;
      }
      if(!board || !isBoard(board) || p.holes.some(id=>!valid.has(id)||byId.get(id)?.part!==board)) return invalid();
      const base=saved.parts[board];
      const kind=kindOf(key);
      if(!base||base.hidden||p.hidden||p.rise!==base.rise||p.deck!==base.deck||!isMountable(kind))return invalid();
      // Use the same centred lead pattern as mount(), including polarity,
      // rotated headers and the offset middle leg of a trimmer.
      if(kind==='stepStick'&&!perfKind(board)){
        if(((p.turn??0)-(base.turn??0))%2===0||p.holes.some(id=>Math.abs(byId.get(id)!.z)>7.621))return invalid();
      }
      if(kind==='tbBridge'&&!perfKind(board)&&(((p.turn??0)-(base.turn??0))%2===0||p.holes.some(id=>Math.abs(byId.get(id)!.z)>10.161)))return invalid();
      if((kind==='tft'||isStrip(kind)||isLogic(kind)||isTransistor(kind)||isBareSensor(kind)||uprightHeader(kind)||isOled(kind))&&!perfKind(board)&&((p.turn??0)-(base.turn??0))%2!==0)return invalid();
      if(isLogic(kind)&&!perfKind(board)&&p.holes.some(id=>Math.abs(byId.get(id)!.z)!==5.08))return invalid();
      const pattern=isStrip(kind)?stripPattern.slice(0,p.pinCount??40):isLogic(kind)&&perfKind(board)?logicPattern(kind,true):leadPatterns[kind],last=pattern.at(-1)!;
      for(const [i,id] of p.holes.entries()){
        if(occupiedPads.has(id))return invalid();
        occupiedPads.add(id);
        const hole=byId.get(id)!;
        const [dx,dz]=pattern[i];
        const lead=worldPoint(p,{x:(dx-last[0]/2)*2.54,z:(dz-last[1]/2)*2.54});
        const actual=worldPoint(base,hole);
        if(Math.hypot(lead.x-actual.x,lead.z-actual.z)>.01)return invalid();
        if(!perfKind(board)&&(kind==='tft'||isStrip(kind)||isTransistor(kind)||isBareSensor(kind)||isOled(kind)||uprightHeader(kind)||kind==='dfPlayer'||isCarrier(kind))&&Math.abs(hole.z)>15.241)return invalid();
      }
    }
    const used=new Set<string>(),pairs=new Set<string>();
    for(const {a,b} of saved.wires){
      const pair=wirePair(a,b);
      if(a===b||pairs.has(pair))return invalid();
      pairs.add(pair);
      for(const id of [a,b]){
        if(used.has(id)&&!isScrewTerminal(id))return invalid();
        used.add(id);
      }
    }
    if(saved.arm!==undefined&&typeof saved.arm!=='boolean')return invalid();
    if(saved.arm){
      const joints=mountedServos(saved);
      if(armKeys.some((_,i)=>!saved.parts[joints[i]]||saved.parts[joints[i]].hidden))return invalid();
      if(saved.parts.armBase&&Object.values(saved.parts).filter(p=>p.armJoint!==undefined).length!==4)return invalid();
    }
    if(saved.wires.every(w=>(w.solid===undefined||typeof w.solid==='boolean') && (w.flat===undefined||typeof w.flat==='boolean') && /^#[a-f0-9]{6}$/i.test(w.color) && (w.bends===undefined || (Array.isArray(w.bends) && w.bends.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)))) && [w.a,w.b].every(id=>valid.has(id)&&available(saved,byId.get(id)!)))) return saved;
  } catch {
    return invalid();
  }
  return invalid();
}

const benchKey='pinflow.bench.2';
const backupKey='pinflow.lastNonemptyCircuit';

export function partCount(layout:Layout) {
  return Object.values(layout.parts).filter(p=>!p.hidden).length;
}

function storedBench(key:string) {
  try {
    const json=localStorage.getItem(key);
    return json?parseBench(JSON.parse(json)):undefined;
  } catch { return undefined; }
}

export function restoreBench():Layout {
  return storedBench(benchKey)??emptyBench();
}

// Old projects only saved Blockly. Keep the last nonempty local layout
// available separately so opening an empty or legacy file cannot erase it.
export function recoveryBench() {
  const current=storedBench(benchKey);
  if(current && partCount(current)) return current;
  return storedBench(backupKey);
}

export function rememberBench(layout:Layout) {
  try {
    const json=JSON.stringify(layout);
    parseBench(JSON.parse(json));
    if(!partCount(layout)) {
      const previous=storedBench(benchKey);
      if(previous && partCount(previous)) localStorage.setItem(backupKey,JSON.stringify(previous));
    }
    localStorage.setItem(benchKey,json);
  } catch { /* Project files are independent of local storage. */ }
}

// 5V → top + bus → 220 Ω → LED → top − bus → GND.
export function powerExample():Layout {
  const layout:Layout={parts:{
    uno:{x:-51,z:0},breadboard:{x:0,z:0,hidden:true},halfboard:{x:40,z:0},
    led:{x:0,z:0,hidden:true},resistor:{x:0,z:0,hidden:true}
  },wires:[]};
  const withR=place(layout,'resistor',{x:40-5*2.54,z:-7.62})!;
  const ready=place(withR,'led',{x:40+3*2.54,z:-10.16})!;
  ready.wires=[
    {a:'5V',b:'BBH T+1',color:colors.Red},
    {a:'GND 1',b:'BBH T-3',color:colors.Black},
    {a:'BBH T+7',b:'BBH A8',color:colors.Red},
    {a:'BBH B13',b:'BBH A18',color:colors.Yellow},
    {a:'BBH E19',b:'BBH T-19',color:colors.Black},
  ];
  return ready;
}

export function rainExample():Layout {
  const layout=emptyBench();
  layout.parts.uno={x:-12,z:46,turn:2};
  layout.parts.basil={x:48,z:-40};
  layout.parts.waterBottle={x:-113,z:39};
  layout.parts.rainPlate={x:-65,z:-65,probeOffset:{x:-6,z:14}};
  layout.physics={room:{lighting:{...night},rain:0,temperature:23}};
  layout.wires=[
    ['5V','FC37 VCC',colors.Red],['GND 1','FC37 GND',colors.Black],
    ['A0','FC37 AO',colors.Yellow],['D2','FC37 DO',colors.Blue],
  ].map(([a,b,color])=>({a,b,color}));
  return layout;
}

export function scaleExample():Layout {
  let layout=emptyBench();
  layout.parts.uno={x:-88,z:21};
  const base=layout.parts.scaleBase={x:25,z:0};
  layout=stackPart(layout,'loadCell','scaleBase',base)!;
  layout=stackPart(layout,'hxAmp','scaleBase',base)!;
  layout=stackPart(layout,'scalePan','scaleBase',base)!;
  layout.parts.loadCell.sense=[1250,5];
  layout.wires=[
    ['CELL E+','HX711 E+',colors.Red],['CELL E-','HX711 E-',colors.Black],
    ['CELL S-','HX711 A-',colors.White],['CELL S+','HX711 A+',colors.Green],
    ['5V','HX711 VCC',colors.Red],['GND 1','HX711 GND',colors.Black],
    ['D2','HX711 DT',colors.Blue],['D3','HX711 SCK',colors.Yellow],
  ].map(([a,b,color])=>({a,b,color}));
  return layout;
}

export function keypadExample():Layout {
  const layout=emptyBench();
  layout.parts.keypad={x:0,z:-34};
  layout.parts.uno={x:-18.75,z:107};
  const palette=[colors.Red,colors.Orange,colors.Yellow,colors.Green,colors.Teal,colors.Blue,colors.Indigo,colors.Violet];
  layout.wires=keypadLines.map((line,i)=>({a:keypadSocket(line),b:'D'+(9-i),color:palette[i]}));
  return layout;
}

export function oledExample(spi=false){
  const layout=emptyBench();
  layout.parts.uno={x:-31,z:0};
  const part=spi?'oledSpi':'oled';
  layout.parts[part]={x:38,z:0};
  layout.flat=true;
  const pins=spi?['GND','5V','D13','D11','D8','D9','D10']:['5V','GND','A5','A4'];
  const palette=spi?[colors.Black,colors.Red,colors.Yellow,colors.Green,colors.Orange,colors.Blue,colors.Purple]:
    [colors.Red,colors.Black,colors.Yellow,colors.Green];
  layout.wires=oledPins[part].map((name,i)=>({a:pins[i],b:oledId(part,name),color:palette[i]}));
  return layout;
}
export function lcdExample(kind?:HeaderKind):Layout {
  if(kind) {
    const layout=emptyBench();
    layout.parts[kind]={x:-54,z:0};
    layout.parts.lcd={x:39,z:0};
    const dev=kind==='espDev', nano=kind==='nano';
    layout.wires=[
      {a:nano?'NANO GND1':dev?'ESP GND2':kind==='wroomU'?'WROOM GND2':'MCU GND2',b:'LCD GND',color:colors.Black},
      {a:nano?'NANO 5V':dev?'ESP VIN':kind==='wroomU'?'WROOM 5V':'MCU 5V',b:'LCD VCC',color:colors.Red},
      {a:nano?'NANO A4':dev?'ESP D21':kind==='wroomU'?'WROOM IO21':'MCU P21',b:'LCD SDA',color:colors.Green},
      {a:nano?'NANO A5':dev?'ESP D22':kind==='wroomU'?'WROOM IO22':'MCU P22',b:'LCD SCL',color:colors.Yellow},
    ];
    if(kind==='wroomU'){
      // Run 5 V around the USB end, away from the antenna and module markings.
      layout.wires[1].flat=true;
      layout.wires[1].bends=[{x:-74,z:31},{x:-25,z:31},{x:-25,z:-10.54}];
    }
    return layout;
  }
  return {
    parts:{
      uno:{x:-58,z:0},lcd:{x:55,z:0},
      breadboard:{x:0,z:0,hidden:true},led:{x:0,z:0,hidden:true},resistor:{x:0,z:0,hidden:true}
    },
    wires:[
      {a:'GND',b:'LCD GND',color:colors.Black},
      {a:'5V',b:'LCD VCC',color:colors.Red},
      {a:'A4',b:'LCD SDA',color:colors.Green},
      {a:'A5',b:'LCD SCL',color:colors.Yellow}
    ]
  };
}
