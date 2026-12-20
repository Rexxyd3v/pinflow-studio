import {insideMat,matOptions,type MatSize} from './mat.ts';
import {headerBoards,headerPins,espFlipHeight,isCarrier,validSettings,type EspSettings,type HeaderKind} from '../boards/esp/espPins.ts';
import {capacitorRatings,diodeProfiles,type Diode,ledProfiles,resistanceBands,type LedColor} from '../electronics/componentValues.ts';

export type Part = 'dfPlayer' | 'sdModule' | 'microSd' | 'speaker' | HeaderKind | typeof carParts[number] | 'ttMotor' | 'wheel' | 'driver' | 'capacitor' | 'diode' | 'ldr' | 'battery' | 'batteryPair' | 'batteryTriple' | 'batteryQuad' | 'buck' | 'relay' | 'trimmer' | 'activeBuzzer' | 'passiveBuzzer' | 'button' | 'rgb' | 'sonar' | 'servo' | 'lcd' | 'halfboard' | 'fullboard' | 'breadboard' | 'uno' | 'led' | 'resistor';
export type Point = EspSettings & { x: number; z: number; cardId?:string; pickup?:{board:string;pin:2|3}; usbDrive?:string; usbInserted?:boolean; reader?:string; deck?:string; group?:string; hidden?: boolean; ledColor?:LedColor; resistance?:number; speakerOhms?:4|8|16; wiper?:number; lcdAddress?:number; loadPercent?:number; wheel?:string; rearWheel?:string; capacityMah?:number; chargePercent?:number; uf?:number; rating?:number; diode?:Diode; coil?:5|12; lux?:number; cells?:number; setpoint?:number; showInput?:boolean; activeLow?:boolean; turn?: number; flipped?:boolean; holes?: string[] };
export type Wire = { a: string; b: string; color: string; bends?: Pick<Point,"x"|"z">[]; flat?:boolean };
export type Environment={losses?:boolean;variation?:boolean;bounce?:boolean;sonar?:boolean;light?:number;grip?:number;payload?:number;traction?:number};
export type Layout = { matSize?:MatSize; physics?:Environment; arm?:boolean; parts: Record<string, Point>; wires: Wire[]; flat?:boolean };

export function setWireHeight(layout:Layout,flat:boolean,index?:number):Layout {
  if(index!==undefined) return {...layout,wires:layout.wires.map((w,i)=>i===index?{...w,flat}:w)};
  return {...layout,flat,wires:layout.wires.map(w=>({...w,flat:undefined}))};
}
export type Socket = Point & { id: string; part: string; y: number; entry?: 'clamp'|'header'|'lead' };
export const colors = {
  Red:'#e43738', Orange:'#f97416', Yellow:'#eaa615', Lemon:'#ffe337', Lime:'#8acd28', Green:'#159569',
  Mint:'#48dfa6', Teal:'#088c96', Cyan:'#12c7df', Sky:'#76bafa', Blue:'#2475dd', Navy:'#223c88',
  Indigo:'#5144cb', Violet:'#964bdd', Purple:'#732598', Magenta:'#d432bd', Pink:'#ff70aa', Rose:'#de185c',
  Brown:'#814528', Tan:'#c79968', White:'#ffffff', Silver:'#c6cbd3', Gray:'#78818e', Black:'#303239',
};
export const sizes = {
  dfPlayer:[11,11], speaker:[19.3,30], sdModule:[28,12], microSd:[7.5,5.5],
  chassisTwo:[117,93], chassisFour:[135,95], caster:[19,16], encoderDisc:[11.6,1.6], motorBracket:[10,3], spacer:[3.25,3.25],
  ttMotor:[39,18.6], wheel:[32.6,12], driver:[15,11.5], nano:[9,24.5], nodeWifi:[12.7,25.5], espDev:[14.1,27], nodeMcu:[12.7,26],
  capacitor:[9,4.5], diode:[13,4], ldr:[8,4], battery:[11,48], batteryPair:[21,48],
  batteryTriple:[31,48], batteryQuad:[41,48], buck:[33,18], relay:[23,10],
  trimmer:[11,10], activeBuzzer:[11,7], passiveBuzzer:[11,7], button:[6,7], rgb:[11.5,5], sonar:[23,17], servo:[23,20], lcd:[55,19], halfboard:[42,28],fullboard:[83,28],breadboard:[24,19], uno: [41,28], resistor: [14,7], led: [11,8] };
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
export const sockets: Socket[] = [];
function row(x: number, z: number, names: string[]) {
  names.forEach((id,i)=>{
    if (id) sockets.push({part:'uno',id,x:x+2.54*i-30,y:12.22,z:26.67-z});
  });
}
row(18.796,50.8,['SCL','SDA','AREF','GND','D13','D12','D11','D10','D9','D8']);
row(45.72,50.8,['D7','D6','D5','D4','D3','D2','D1','D0']);
row(27.94,2.54,['','IOREF','RESET','3V3','5V','GND 1','GND 2','VIN']);
row(50.8,2.54,['A0','A1','A2','A3','A4','A5']);
for (const sign of [-1,1]) {
  sockets.push({part:'resistor',id:sign<0?'R1 A':'R1 B',x:sign*10.5,y:7,z:0});
  sockets.push({part:'led',id:sign<0?'LED +':'LED −',x:sign*7,y:7,z:0});
}

export const twoLeadParts=['capacitor','diode','ldr'] as const;
export const holderSlots={battery:1,batteryPair:2,batteryTriple:3,batteryQuad:4} as const;
export function installedCells(key:Holder,p:Point) {
  return p.cells??holderSlots[key];
}
export type Holder=keyof typeof holderSlots;
export function isHolder(kind:Part):kind is Holder {return Object.hasOwn(holderSlots,kind);}
export const terminals={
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
    const entry=part==='driver'?(i<6?'header':'clamp'):part==='ttMotor'?'lead':isHolder(part)?'lead':part==='buck'?'clamp':part==='relay'?(i<3?'header':'clamp'):undefined;
    sockets.push({part,id:terminals[part][i],x,y,z,entry});
  });
}
for(const kind of twoLeadParts) {
  const dx=kind==='diode'?10.8:kind==='ldr'?5.7:6.6;
  contacts(kind,[[-dx,7,0],[dx,7,0]]);
}
for(const kind of Object.keys(holderSlots) as Holder[]) contacts(kind,[[5,2.3,48],[-5,2.3,48]]);
contacts('ttMotor',[[33.35,7.23,-5.24],[33.35,7.23,3.60]]);
contacts('driver',[
  ...Array.from({length:6},(_,i)=>[13.49,10.94,(i-2.5)*2.54]),
  ...[-7.62,-2.54,2.54,7.62].map(z=>[-14.96,4.8,z])
]);
contacts('buck',[[31.37,4.8,2.54],[31.37,4.8,-2.54],[-31.37,4.8,2.54],[-31.37,4.8,-2.54]]);
contacts('relay',[[15.32,10.94,-2.54],[15.32,10.94,0],[15.32,10.94,2.54],
                  [-21.3,4.8,-5.08],[-21.3,4.8,0],[-21.3,4.8,5.08]]);

export const trimmerPins=['POT 1','POT W','POT 3'];
trimmerPins.forEach((id,i)=>sockets.push({part:'trimmer',id,x:(i-1)*8,y:7,z:i===1?8:0}));

export const buzzerTypes=['activeBuzzer','passiveBuzzer'] as const;
export function isBuzzer(key:string) {
  const kind=kindOf(key);
  return kind==='activeBuzzer'||kind==='passiveBuzzer';
}
export function buzzerPins(key:string) {
  const prefix=kindOf(key)==='speaker'?'SPK':kindOf(key)==='activeBuzzer'?'ABZ':'PBZ';
  return ['+','−'].map(sign=>pin(key,prefix+' '+sign));
}
for(const part of buzzerTypes) buzzerPins(part).forEach((id,i)=>
  sockets.push({part,id,x:i?8.9:-8.9,y:7,z:0}));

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
// The loose LED's adapter fans the four leads out to two pairs of sockets.
// The bare package still seats on four consecutive 2.54 mm breadboard holes.
const rgbSockets=[['R',-9.55],['GND',-6.35],['G',6.35],['B',9.55]] as const;
for(const [name,x] of rgbSockets) sockets.push({part:'rgb',id:'RGB '+name,x,y:7,z:-2.25});
['A1','A2','B1','B2'].forEach((name,i)=>sockets.push({
  part:'button',id:'SW '+name,x:i<2?-2.54:2.54,y:2.6,z:i%2?-5.08:5.08,
}));
['VCC','TRIG','ECHO','GND'].forEach((name,i)=>sockets.push({
  part:'sonar',id:'SONAR '+name,x:(i-1.5)*2.54,y:1.65,z:0,
}));

// SG90 extension lead ends in an upright three-position female connector.
['GND','VCC','SIG'].forEach((name,i)=>sockets.push({
  part:'servo',id:'SERVO '+name,x:-9+(i-1)*2.54,y:15.31,z:16,
}));

// Horizontal male header on the reverse; socket marker sits on the exposed pin.
export const lcdPins=['GND','VCC','SDA','SCL'] as const;
lcdPins.forEach((name,i)=>sockets.push({part:'lcd',id:'LCD '+name,x:-45,y:4.495,z:i*2.54-13.08}));
for(const part of ['espDev','nodeMcu','nano','nodeWifi'] as const) {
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
export function socketPoint(base:Point,s:Socket,wired=false) {
  const h=lift(s.part,base);
  if(kindOf(s.part)==='sdModule'&&base.holes)
    return {...worldPoint(base,{x:-s.z,z:0}),y:h+8};
  if(kindOf(s.part)==='dfPlayer')return {...worldPoint(base,s),y:h+dfHeight(base,wired)+s.y};
  if(isCarrier(kindOf(s.part))) {
    const x=base.flipped?-s.x:s.x;
    return {...worldPoint(base,{x,z:s.z}),y:h+espHeight(base,wired,kindOf(s.part)==='nano')+(base.flipped?(isIcsp(s)?-s.y:0):s.y)};
  }
  if(kindOf(s.part)==='ttMotor')return {...worldPoint(base,s),y:s.y+h};
  const flipped=base.flipped && kindOf(s.part)==='lcd';
  return {...worldPoint(base,flipped?{x:-s.x,z:s.z}:s),y:h+(flipped?lcdFlipHeight-s.y:s.y)};
}

// Positions in millimetres. Socket coordinates are where the user points.
// Female plugs slide down the post. Male plugs seat against the clamp mouth.
export function jumperSeat(base:Point,s:Socket) {
  const kind=kindOf(s.part);
  if(kind==='dfPlayer')return {...worldPoint(base,s),direction:{x:0,y:-1,z:0},female:true,y:lift(s.part,base)+dfHeight(base,true)};
  if(isCarrier(kind)) {
    const tip=socketPoint(base,s,true);
    const sign=base.flipped?-1:1;
    const y=lift(s.part,base)+espHeight(base,true,kind==='nano')+sign*(isIcsp(s)?13.14:6.46);
    return {direction:{x:0,y:isIcsp(s)?sign:-sign,z:0},female:true,x:tip.x,y,z:tip.z};
  }
  const outward=kind==='ttMotor'||kind==='sdModule'?{x:1,z:0}:s.entry==='clamp'?{x:Math.sign(s.x),z:0}:s.entry==='lead'?{x:0,z:1}:
    kind==='lcd'?{x:base.flipped?1:-1,z:0}:kind==='sonar'?{x:0,z:-1}:undefined;
  const direction=outward?{...spin(outward.x,outward.z,base.turn??0),y:0}:{x:0,y:1,z:0};
  const female=s.entry==='header'||s.entry==='lead'||kind==='lcd'||kind==='sonar';
  const offset=s.entry==='header'?-6.7:s.entry==='lead'?-2:kind==='sonar'?-1.2:kind==='lcd'?-3.1:0;
  const tip=socketPoint(base,s);
  return {direction,female,x:tip.x+offset*direction.x,y:tip.y+offset*direction.y,z:tip.z+offset*direction.z};
}

export const boardSpecs={
  breadboard:{columns:17,prefix:'BB',rail:0},
  halfboard:{columns:30,prefix:'BBH',rail:25},
  fullboard:{columns:63,prefix:'BBF',rail:50},
};
export type BoardKind=keyof typeof boardSpecs;
export function isBoard(key:string) {return Object.hasOwn(boardSpecs,kindOf(key));}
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
export const boardHoles={breadboard:makeHoles('breadboard'),halfboard:makeHoles('halfboard'),fullboard:makeHoles('fullboard')};
for(const list of Object.values(boardHoles)) sockets.push(...list);
export const byId=new Map(sockets.map(s=>[s.id,s]));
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
  if(kind===key) return id;
  const n=key.slice(kind.length);
  if(kind==='uno') return 'U'+n+' '+id;
  return id.replace(/^(BB[HF]?|NANO|WIFI|ESP|MCU|SERVO|SONAR|CAP|DIO|LDR|BAT|PAIR|TRIPLE|QUAD|BUCK|DRV|TT|RELAY|POT|DF|SPK|SD|ABZ|PBZ|RGB|SW|LCD|LED|R1)/,prefix=>(prefix==='R1'?'R':prefix)+n);
}

const templates=new Map<string,Socket[]>();
export function getSockets(layout:Layout) {
  return Object.keys(layout.parts).flatMap(key=>{
    if(!templates.has(key)) {
      const list=sockets.filter(s=>s.part===kindOf(key)).map(s=>({...s,part:key,id:pin(key,s.id)}));
      templates.set(key,list);
      for(const socket of list) byId.set(socket.id,socket);
    }
    return templates.get(key)!;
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

// Leave the lens visible from above when an unbent lead crosses the adapter.
// A guide belongs to the rendered cable only, so moving the part recomputes it.
export function rgbWireGuide(layout:Layout,id:string,other:Point) {
  const socket=byId.get(id);
  if(!socket || kindOf(socket.part)!=='rgb') return;
  const base=layout.parts[socket.part];
  if(!base || base.holes) return;
  const start=worldPoint(base,socket);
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

export function placedBounds(key:string,p:Point){
  if(kindOf(key)==='sdModule'&&p.holes)return (p.turn??0)%2?[3,12]:[12,3];
  return boundsOf(key,p.turn);
}

export function fitsMat(layout:Layout,size:MatSize){
  return Object.entries(layout.parts).every(([id,p])=>{
    if(p.hidden)return true;
    const [w,d]=placedBounds(id,p);
    return insideMat(size,p,w,d);
  })&&layout.wires.every(w=>!w.bends||w.bends.every(p=>insideMat(size,p)));
}

export function available(layout:Layout,s:Socket) {
  const part=layout.parts[s.part];
  if(!part || part.hidden || (part.holes && !isIcsp(s))) return false;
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

function boardAt(layout:Layout,point:Point) {
  return Object.keys(layout.parts).find(key=>{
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
  if(kind==='dfPlayer')return [rect(10.15,10.25)];
  if(kind==='sdModule')return [{...rect(12,2.1),...worldPoint(p,{x:0,z:-.84})}];
  if(isCarrier(kind)) {
    const {width,length}=headerBoards[kind];
    // Allow a header sleeve to sit against the bevel of the PCB edge.
    return [rect(width/2-.16,length/2),{...rect(3.8,1.1),...worldPoint(p,{x:0,z:length/2+.65})}];
  }
  if(kindOf(key)==='diode') return [rect(4.85,2.57),rect(8.2,.58)];
  if(kindOf(key)==='trimmer') return [rect(4.77,4.77)];
  if(kindOf(key)==='button') return [rect(3.08,3.08)];
  if(kindOf(key)==='sonar') return [
    {...rect(22.4,1.9),...worldPoint(p,{x:0,z:1.2})},
    ...[-12.83,12.83].map(x=>({...rect(8,5.6),...worldPoint(p,{x,z:8.2})})),
  ];
  if(kindOf(key)!=='resistor') return [];
  return [rect(3.20,1.16),rect(6.64,.29)];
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
  sdModule:sdPins.map((_,i)=>[-i,0]),
  dfPlayer:dfPins.flatMap((row,side)=>row.map((_,i)=>[side*7,i])),
  nano:headerPins('nano').map(s=>[s.dx,s.dz]),
  nodeWifi:headerPins('nodeWifi').map(s=>[s.dx,s.dz]),
  espDev:headerPins('espDev').map(s=>[s.dx,s.dz]),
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

function mount(layout:Layout,key:string,point:Point,boardKey:string,turn:number,assist:boolean) {
  const board=layout.parts[boardKey];
  const kind=kindOf(key);
  if(!isMountable(kind)) return;
  const esp=isCarrier(kind)||kind==='dfPlayer';
  const sd=kind==='sdModule';
  if(sd){
    if(layout.wires.some(w=>[w.a,w.b].some(id=>byId.get(id)?.part===key)))return;
    if((turn-(board.turn??0))%2!==0)turn=(turn+1)%4;
  }
  // Always straddle the trench. Never discard jumpers to seat a wired module.
  if(esp) {
    if(layout.wires.some(w=>[w.a,w.b].some(id=>byId.get(id)?.part===key && !isIcsp(byId.get(id)!)))) return;
    if((turn-(board.turn??0))%2===0) turn=(turn+1)%4;
  }
  const offsets=leadPatterns[kind].map(([x,z])=>spin(x,z,turn-(board.turn??0)));
  const pairs=[];
  const grid=grids.get(kindOf(boardKey))!;
  for(const left of grid.values()) {
    // Six separate strips, never the common power rails.
    if(sd&&Math.abs(left.z)>15.241)continue;
    // Reject impossible starting rows before probing all 30/38 positions.
    if(esp && Math.abs(left.z+1.27*offsets.at(-1)!.z)>2.541) continue;
    const contacts=offsets.map(({x,z})=>grid.get(coordinate(left,x,z)));
    if(!contacts.every(contact=>contact!==undefined)) continue;
    const right=contacts.at(-1)!;
    if(esp && (Math.abs(left.z)>15.241 || Math.abs(right.z)>15.241 || left.z*right.z>=0)) continue;
    const center=worldPoint(board,{x:(left.x+right.x)/2,z:(left.z+right.z)/2});
    const d=Math.hypot(point.x-center.x,point.z-center.z);
    if(d<=(esp&&assist?14:6)) pairs.push({contacts,center,d});
  }
  for(const [i,{contacts,center,d}] of pairs.sort((a,b)=>a.d-b.d).entries()) {
    if(i && (!assist || d>3.7)) break;
    const pins=contacts.map(contact=>pin(boardKey,contact.id));
    const shapes=footprints(key,{...center,turn});
    const overlaps=Object.entries(layout.parts).some(([other,p])=>
      key!==other && !p.hidden && p.holes &&
      (p.holes.some(id=>pins.includes(id)) || footprints(other,p).some(otherShape=>
        shapes.some(shape=>overlap(shape,otherShape)))));
    if(overlaps) continue;
    const parts:Layout["parts"]={...layout.parts,[key]:{...componentValues(layout.parts[key]),...center,turn,...(board.deck?{deck:board.deck}:{}),holes:pins}};
    if(sd){
      const [w,d]=placedBounds(key,parts[key]);
      if(!insideMat(layout.matSize,center,w,d))continue;
    }
    if(kind==='dfPlayer'||sd)for(const [id,p] of Object.entries(parts))if(p.reader===key)
      parts[id]={...p,...cardSeat(parts[key],key)};
    const trial={...layout,parts};
    if(layout.wires.some(w=>[w.a,w.b].some(id=>id.startsWith('BB') && !available(trial,byId.get(id)!)))) continue;
    return {...layout,parts,wires:layout.wires.filter(w=>[w.a,w.b].every(id=>byId.get(id)?.part!==key || isIcsp(byId.get(id)!)))};
  }
}

function componentValues(part:Point|undefined) {
  return {
    ...(part?.usbDrive?{usbDrive:part.usbDrive,usbInserted:part.usbInserted}:{}),
    ...(part?.pickup?{pickup:part.pickup}:{}),
    ...(part?.usb!==undefined?{usb:part.usb}:{}),
    ...(part?.gpio?{gpio:part.gpio}:{}),
    ...(part?.lcdAddress!==undefined?{lcdAddress:part.lcdAddress}:{}),
    ...(part?.speakerOhms!==undefined?{speakerOhms:part.speakerOhms}:{}),
    ...(part?.loadPercent!==undefined?{loadPercent:part.loadPercent}:{}),
    ...(part?.chargePercent!==undefined?{chargePercent:part.chargePercent}:{}),
    ...(part?.capacityMah!==undefined?{capacityMah:part.capacityMah}:{}),
    ...(part?.uf!==undefined?{uf:part.uf}:{}),
    ...(part?.rating!==undefined?{rating:part.rating}:{}),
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
  const kind=kindOf(key);
  if(p.reader)return (p.deck?deckTop:0)+(kindOf(p.reader)==='dfPlayer'?4.48:2.18);
  if(!p.deck)return kind==='ttMotor'&&(p.wheel||p.rearWheel)?21:kind==='spacer'?4.8:0;
  if(kind==='ttMotor'||kind==='motorBracket'||kind==='spacer')return 21;
  if(kind==='encoderDisc')return 20.9;
  if(kind==='wheel'||kind==='caster')return 0;
  return deckTop;
}
function localPoint(origin:Point,at:Point){
  return spin(at.x-origin.x,at.z-origin.z,-(origin.turn??0));
}
export function deckAt(layout:Layout,at:Point) {
  return Object.keys(layout.parts).find(key=>{
    const p=layout.parts[key];
    if(!isChassis(key)||p.hidden)return false;
    const {x,z}=localPoint(p,at),u=Math.abs(x),v=Math.abs(z);
    if(kindOf(key)==='chassisFour'){
      return u>109 ? ((u-109)/26)**2+(v/95)**2<=1 : v<=(u<=27||u>=107?95:66.2);
    }
    if(x< -92)return ((x+92)/25)**2+(v/93)**2<=1;
    if(x>92)return ((x-92)/22)**2+(v/67)**2<=1;
    return v<=(x<=-90?92:67);
  });
}
export function gearSeats(kind:Part) {
  return (kind==='chassisFour'?[-47,47]:[-33]).flatMap(x=>[-1,1].map(side=>({
    x,z:side*54,turn:x>0?2:0,side,
  })));
}
function fitted(deck:string,base:Point,part:Part,at:Point,turn:number):Point|undefined {
  const kind=kindOf(deck);
  const seats:Point[]=[];
  if(part==='caster'&&kind==='chassisTwo')seats.push({x:80,z:0});
  if(part==='spacer'&&kind==='chassisFour'){
    for(const s of [-1,1])for(const j of [-1,1]){
      seats.push({x:s*101,z:j*58},{x:s*17,z:j*84});
    }
  }
  for(const m of gearSeats(kind)){
    if(part==='ttMotor')seats.push(m);
    if(part==='encoderDisc')seats.push({x:m.x+(m.turn?22:-22),z:38.8*m.side,turn:m.turn});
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
  const player=kindOf(id)==='dfPlayer';
  const slot=player?{x:0,z:5.98}:module.holes?{x:0,z:sdMount.slotY-sdMount.axis}:{x:sdMount.slotX,z:0};
  return {...worldPoint(module,slot),turn:((module.turn??0)+(player?3:0))%4,deck:module.deck};
}

export function place(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0,looseOnly=false):Layout|undefined {
  if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return;
  const part=kindOf(key);
  const old=layout.parts[key];
  const board=boardAt(layout,point);
  if(isMountable(part) && board) return looseOnly?undefined:mount(layout,key,point,board,turn,false);
  const next={...layout.parts};
  const movingDeck=isChassis(key);
  function clear(id:string,at:Point,...skip:(string|undefined)[]) {
    const [w,h]=boundsOf(id,at.turn);
    if(!insideMat(layout.matSize,at,w,h))return false;
    return Object.entries(next).every(([other,p])=>{
      if(other===id||skip.includes(other)||p.hidden||p.holes)return true;
      if(movingDeck&&p.deck===key)return true;
      if(p.reader&&next[p.reader]?.holes&&byId.get(next[p.reader].holes![0])?.part===id)return true;
      if(at.deck===other)return true;
      if(at.deck&&p.deck===at.deck) {
        const bottom=lift(id,at)<deckTop;
        if(bottom!==(lift(other,p)<deckTop))return true;
        if(bottom && kindOf(id)!==kindOf(other))return true;
      }
      const [ow,oh]=boundsOf(other,p.turn);
      return Math.abs(at.x-p.x)>=w+ow+1 || Math.abs(at.z-p.z)>=h+oh+1;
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
      Math.abs(localPoint(next[p.deck],at).z)>70)&&clear(key,at,id)){
      next[id]={...p,[slot]:key};
      next[key]=at;
      return {...layout,parts:next};
    }
  }
  const frame=movingDeck?undefined:deckAt(layout,point);
  const position=frame?fitted(frame,next[frame],part,point,turn):{x:point.x,z:point.z,turn};
  if(!position)return;
  const moved:Point={...componentValues(old),...position,...(old?.flipped?{flipped:true}:{})};
  if(frame&&lift(key,moved)===deckTop){
    const [w,d]=boundsOf(key,turn);
    // Allow a small connector overhang, but keep the whole support area on acrylic.
    for(const dx of [-.82,.82])for(const dz of [-.82,.82]){
      if(deckAt(layout,{x:moved.x+w*dx,z:moved.z+d*dz})!==frame)return;
    }
  }
  if(!clear(key,moved,old?.wheel,old?.rearWheel,inserted))return;
  if(part==='microSd')moved.cardId=old?.cardId??crypto.randomUUID();
  if(inserted){
    const at=cardSeat(moved,key);
    if(!clear(inserted,at,key))return;
    next[inserted]={...next[inserted],...at};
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
      next[k]={...p,deck:moved.deck,x:point.x+offset.x,z:point.z+offset.z,turn:((p.turn??0)+delta+4)%4};
    }
  }
  if(isBoard(part))for(const [id,p] of Object.entries(next))if(p.reader&&next[p.reader]?.holes)
    next[id]={...p,...cardSeat(next[p.reader],p.reader)};
  return {...layout,parts:next,wires:[...layout.wires]};
}

export function snapMount(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0) {
  const kind=kindOf(key);
  if(!isMountable(kind)) return;
  const board=boardAt(layout,point);
  if(board) return mount(layout,key,point,board,turn,true);
}

// Map the arrow to the closest grid axis in the current camera view.
export function nudgePart(layout:Layout,key:string,arrow:string,azimuth=0):Layout|undefined {
  const p=layout.parts[key];
  const direction=['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].indexOf(arrow);
  if(!p || p.hidden || direction<0) return;
  const step=spin(1,0,direction-Math.round(azimuth/(Math.PI/2)));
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
  const moved=place(layout,key,point);
  if(moved) return moved.wires.length===layout.wires.length?moved:undefined;
  const kind=kindOf(key);
  if(!isMountable(kind)) return;
  // A loose part's stand cannot overlap a board. Seat the leads at the
  // approaching edge instead, without disconnecting any attached jumpers.
  const [w,h]=boundsOf(key,p.turn);
  for(const [id,board] of Object.entries(layout.parts)) {
    if(!isBoard(id) || board.hidden) continue;
    const [bw,bh]=boundsOf(id,board.turn);
    const x=point.x-board.x,z=point.z-board.z;
    if(Math.abs(x)>=w+bw+1 || Math.abs(z)>=h+bh+1 || x*step.x+z*step.z>=0) continue;
    if(Math.abs(step.x?z:x)>(step.x?bh:bw)) continue;
    const edge={x:step.x?board.x-step.x*(bw-4):point.x,z:step.z?board.z-step.z*(bh-4):point.z};
    const seated=mount(layout,key,edge,id,p.turn??0,false);
    if(seated && seated.wires.length===layout.wires.length) return seated;
  }
}

export function rotatePart(layout:Layout,key:string,step=1) {
  const p=layout.parts[key];
  const turn=((p.turn??0)+step+4)%4;
  if(p.holes && (isCarrier(kindOf(key))||kindOf(key)==='dfPlayer'||kindOf(key)==='sdModule')) return snapMount(layout,key,p,((p.turn??0)+2)%4);
  if(p.holes) return snapMount(layout,key,p,turn);
  return place(layout,key,p,turn);
}

export function net(id:string) {
  const rail=/^(BB[HF]\d*) ([TB][+-])\d+$/.exec(id);
  if(rail) return rail[1]+' '+rail[2];
  const match=/^(BB[HF]?\d*) ([A-J])(\d+)$/.exec(id);
  if(!match) return id;
  return match[1]+(match[2]<'F'?'upper':'lower')+match[3];
}

export function removePart(layout:Layout,key:string):Layout {
  const next={...layout.parts};
  const removed=new Set([key]);
  // Removing the acrylic keeps every detachable part and electrical link.
  if(isChassis(key))for(const [id,p] of Object.entries(next))if(p.deck===key){
    next[id]={...p};delete next[id].deck;
  }
  // A breadboard and the parts seated in it move and undo as a group.
  for(const [id,p] of Object.entries(next)) {
    if(p.reader===key){next[id]={...next[id]};delete next[id].reader;}
    if(p.holes && byId.get(p.holes[0])?.part===key) removed.add(id);
    for(const slot of slots)if(p[slot]===key){next[id]={...p};delete next[id][slot];}
  }
  for(const [id,p] of Object.entries(next))if(p.reader&&removed.has(p.reader)){
    next[id]={...p};delete next[id].reader;
  }
  for(const [id,p] of Object.entries(next))if(p.pickup&&removed.has(p.pickup.board)){
    next[id]={...p};delete next[id].pickup;
  }
  for(const id of removed) {
    if(parts.includes(id as Part)) next[id]={x:0,z:0,hidden:true};
    else delete next[id];
  }
  const wires=layout.wires.filter(w=>[w.a,w.b].every(id=>!removed.has(byId.get(id)!.part)));
  const result={...layout,parts:next,wires};
  if(layout.arm && /^servo[234]?$/.test(key))delete result.arm;
  return result;
}

export function emptyBench():Layout {
  return {parts:Object.fromEntries(parts.map(key=>[key,{x:0,z:0,hidden:true}])),wires:[]};
}

export function parseBench(value:unknown):Layout {
  const invalid=()=>{throw new Error('The project contains an invalid circuit layout.');};
  const saved=value as Layout;
  try {
    if(!saved || !saved.parts || Array.isArray(saved.parts) || typeof saved.parts!=='object' || !Array.isArray(saved.wires)) return invalid();
    if(saved.matSize!==undefined&&!matOptions.includes(saved.matSize))return invalid();
    if(saved.physics!==undefined){
      const env=saved.physics;
      if(!env||typeof env!=='object'||Array.isArray(env))return invalid();
      for(const [name,value] of Object.entries(env)){
        if(['losses','variation','bounce','sonar'].includes(name)){if(typeof value!=='boolean')return invalid();}
        else if(!['light','grip','payload','traction'].includes(name)||typeof value!=='number'||!Number.isFinite(value)||value<0||
          value>(name==='light'?100000:name==='payload'?500:100))return invalid();
      }
    }
    if([saved,...saved.wires].some(item=>item.flat!==undefined && typeof item.flat!=='boolean')) return invalid();
    if(parts.some(k=>!saved.parts[k]) || Object.keys(saved.parts).some(k=>!/^(dfPlayer|speaker|sdModule|microSd|chassisTwo|chassisFour|caster|encoderDisc|motorBracket|spacer|nano|nodeWifi|espDev|nodeMcu|driver|ttMotor|wheel|capacitor|diode|ldr|battery|batteryPair|batteryTriple|batteryQuad|buck|relay|trimmer|activeBuzzer|passiveBuzzer|button|rgb|sonar|servo|lcd|uno|breadboard|halfboard|fullboard|led|resistor)([2-9]|[1-9]\d+)?$/.test(k))) return invalid();

    const attached=new Set<string>();
    const cards=new Set<string>();
    for(const key in saved.parts) {
      const p=saved.parts[key];
      const kind=kindOf(key);
      if(p.pickup!==undefined&&(kind!=='encoderDisc'||!p.pickup||typeof p.pickup.board!=='string'||!/^(uno|nano)\d*$/.test(p.pickup.board)||!saved.parts[p.pickup.board]||saved.parts[p.pickup.board].hidden||![2,3].includes(p.pickup.pin)))return invalid();
      if(p.usbDrive!==undefined||p.usbInserted!==undefined){
        if(kind!=='dfPlayer'||typeof p.usbInserted!=='boolean'||typeof p.usbDrive!=='string'||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(p.usbDrive)||cards.has(p.usbDrive))return invalid();
        cards.add(p.usbDrive);
      }
      if(kind==='microSd'){
        if(typeof p.cardId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(p.cardId)||cards.has(p.cardId))return invalid();
        cards.add(p.cardId);
        if(p.reader!==undefined){
          if(typeof p.reader!=='string'||!['dfPlayer','sdModule'].includes(kindOf(p.reader))||attached.has(p.reader))return invalid();
          const base=saved.parts[p.reader];
          if(!base||base.hidden||p.hidden)return invalid();
          const seat=cardSeat(base,p.reader);
          if(p.deck!==seat.deck||p.turn!==seat.turn||Math.hypot(seat.x-p.x,seat.z-p.z)>.01)return invalid();
          attached.add(p.reader);
        }
      }else if(p.cardId!==undefined||p.reader!==undefined)return invalid();
      if(p.chargePercent!==undefined&&(!isHolder(kind)||!Number.isFinite(p.chargePercent)||p.chargePercent<0||p.chargePercent>100))return invalid();
      if(p.group!==undefined&&(typeof p.group!=='string'||!/^group[1-9][0-9]{0,7}$/.test(p.group)))return invalid();
      if(p.deck!==undefined&&(typeof p.deck!=='string'||!isChassis(p.deck)||isChassis(key)||
        !saved.parts[p.deck]||saved.parts[p.deck].hidden||p.hidden))return invalid();
      if(isCarrier(kind)?!validSettings(kind,p):p.gpio!==undefined||(p.usb!==undefined&&(kind!=='uno'||typeof p.usb!=='boolean'))) return invalid();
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
      if(p.diode!==undefined && (kind!=='diode'||typeof p.diode!=='string'||!Object.hasOwn(diodeProfiles,p.diode))) return invalid();
      if(p.lcdAddress!==undefined && (kind!=='lcd'||![0x27,0x3f].includes(p.lcdAddress)))return invalid();
      if(p.speakerOhms!==undefined&&(kind!=='speaker'||![4,8,16].includes(p.speakerOhms)))return invalid();
      if(p.loadPercent!==undefined && ((kind!=='servo'&&kind!=='ttMotor')||!Number.isInteger(p.loadPercent)||p.loadPercent<0||p.loadPercent>100))return invalid();
      if(p.capacityMah!==undefined && (!isHolder(kind)||!Number.isInteger(p.capacityMah)||p.capacityMah<100||p.capacityMah>5000))return invalid();
      if(p.coil!==undefined && (kind!=='relay'||![5,12].includes(p.coil))) return invalid();
      if(p.lux!==undefined && (kind!=='ldr'||!Number.isFinite(p.lux)||p.lux<0||p.lux>100000)) return invalid();
      if(p.cells!==undefined && (!isHolder(kind)||!Number.isInteger(p.cells)||p.cells<0||p.cells>holderSlots[kind])) return invalid();
      if(p.setpoint!==undefined && (kind!=='buck'||!Number.isFinite(p.setpoint)||p.setpoint<1.2||p.setpoint>37)) return invalid();
      if(p.showInput!==undefined && (kind!=='buck'||typeof p.showInput!=='boolean')) return invalid();
      if(p.activeLow!==undefined && (kind!=='relay'||typeof p.activeLow!=='boolean')) return invalid();
      if(p.wiper!==undefined && (kindOf(key)!=='trimmer'||!Number.isFinite(p.wiper)||p.wiper<0||p.wiper>100)) return invalid();
      if(p.ledColor!==undefined && (kindOf(key)!=='led' || !Object.hasOwn(ledProfiles,p.ledColor))) return invalid();
      if(p.resistance!==undefined && (kindOf(key)!=='resistor' || !resistanceBands(p.resistance))) return invalid();
      if(p.flipped!==undefined && (typeof p.flipped!=='boolean' || (kind!=='lcd' && (!isCarrier(kind)||p.holes)))) return invalid();
      if(p.turn!==undefined && ![0,1,2,3].includes(p.turn)) return invalid();
      if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||(p.holes!==undefined && (!Array.isArray(p.holes) || !isMountable(kindOf(key)) || p.holes.length!==leadPatterns[kindOf(key) as keyof typeof leadPatterns].length || new Set(p.holes).size!==p.holes.length))) return invalid();
    }
    const valid=new Set(getSockets(saved).map(s=>s.id));
    for(const [key,p] of Object.entries(saved.parts)) {
      if(!p.holes) continue;
      const board=byId.get(p.holes[0])?.part;
      if(!board || !isBoard(board) || p.holes.some(id=>!valid.has(id)||byId.get(id)?.part!==board)) return invalid();
      const kind=kindOf(key);
      if(kind==='sdModule'){
        const base=saved.parts[board];
        if(base.hidden||base.deck!==p.deck||p.holes.some((id,i)=>{
          const hole=byId.get(id)!;
          const a=worldPoint(base,hole),b=socketPoint(p,byId.get(pin(key,'SD '+sdPins[i]))!);
          return Math.abs(hole.z)>15.241||Math.hypot(a.x-b.x,a.z-b.z)>.01;
        }))return invalid();
      }
      if(isCarrier(kind)||kind==='dfPlayer') {
        const row=kind==='dfPlayer'?sockets.filter(s=>s.part===kind):headerPins(kind);
        if(p.holes.some((id,i)=>{
          const hole=byId.get(id)!;
          const a=worldPoint(saved.parts[board],hole),b=worldPoint(p,row[i]);
          return Math.abs(hole.z)>15.241 || Math.hypot(a.x-b.x,a.z-b.z)>.01;
        })) return invalid();
      }
    }
    const ends=saved.wires.flatMap(w=>[w.a,w.b]);
    if(new Set(ends).size!==ends.length) return invalid();
    if(saved.arm!==undefined && (typeof saved.arm!=='boolean'||(saved.arm&&['servo','servo2','servo3','servo4'].some(k=>!saved.parts[k]||saved.parts[k].hidden))))return invalid();
    if(saved.wires.every(w=>/^#[a-f0-9]{6}$/i.test(w.color) && (w.bends===undefined || (Array.isArray(w.bends) && w.bends.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)))) && [w.a,w.b].every(id=>valid.has(id)&&available(saved,byId.get(id)!)))) return saved;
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

// Older saves can include hidden placeholders even when no ESP8266 is installed.
export function hasLegacyEsp(layout?:Layout){
  return !!layout && Object.entries(layout.parts).some(([id,p])=>kindOf(id)==='nodeWifi'&&!p.hidden);
}

function storedBench(key:string) {
  try {
    const json=localStorage.getItem(key);
    const layout=json?parseBench(JSON.parse(json)):undefined;
    if(hasLegacyEsp(layout)){
      if(json&&!localStorage.getItem(key+'.esp8266'))localStorage.setItem(key+'.esp8266',json);
      return undefined;
    }
    return layout;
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
    if(!partCount(layout)) {
      const previous=storedBench(benchKey);
      if(previous && partCount(previous)) localStorage.setItem(backupKey,JSON.stringify(previous));
    }
    localStorage.setItem(benchKey,JSON.stringify(layout));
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

export function lcdExample(kind?:HeaderKind):Layout {
  if(kind) {
    const layout=emptyBench();
    layout.parts[kind]={x:-54,z:0};
    layout.parts.lcd={x:39,z:0};
    const dev=kind==='espDev', wifi=kind==='nodeWifi', nano=kind==='nano';
    layout.wires=[
      {a:nano?'NANO GND1':wifi?'WIFI GND2':dev?'ESP GND2':'MCU GND2',b:'LCD GND',color:colors.Black},
      {a:nano?'NANO 5V':wifi?'WIFI VIN':dev?'ESP VIN':'MCU 5V',b:'LCD VCC',color:colors.Red},
      {a:nano?'NANO A4':wifi?'WIFI D2':dev?'ESP D21':'MCU P21',b:'LCD SDA',color:colors.Green},
      {a:nano?'NANO A5':wifi?'WIFI D1':dev?'ESP D22':'MCU P22',b:'LCD SCL',color:colors.Yellow},
    ];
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
