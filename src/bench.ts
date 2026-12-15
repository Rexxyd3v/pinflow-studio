import {ledProfiles,resistanceBands,type LedColor} from './componentValues.ts';

export type Part = 'trimmer' | 'activeBuzzer' | 'passiveBuzzer' | 'button' | 'rgb' | 'sonar' | 'servo' | 'lcd' | 'halfboard' | 'fullboard' | 'breadboard' | 'uno' | 'led' | 'resistor';
export type Point = { x: number; z: number; hidden?: boolean; ledColor?:LedColor; resistance?:number; wiper?:number; turn?: number; flipped?:boolean; holes?: string[] };
export type Wire = { a: string; b: string; color: string; bends?: Pick<Point,"x"|"z">[]; flat?:boolean };
export type Layout = { parts: Record<string, Point>; wires: Wire[]; flat?:boolean };

export function setWireHeight(layout:Layout,flat:boolean,index?:number):Layout {
  if(index!==undefined) return {...layout,wires:layout.wires.map((w,i)=>i===index?{...w,flat}:w)};
  return {...layout,flat,wires:layout.wires.map(w=>({...w,flat:undefined}))};
}
export type Socket = Point & { id: string; part: string; y: number };
export const colors = {
  Red:'#e43738', Orange:'#f97416', Yellow:'#eaa615', Lemon:'#ffe337', Lime:'#8acd28', Green:'#159569',
  Mint:'#48dfa6', Teal:'#088c96', Cyan:'#12c7df', Sky:'#76bafa', Blue:'#2475dd', Navy:'#223c88',
  Indigo:'#5144cb', Violet:'#964bdd', Purple:'#732598', Magenta:'#d432bd', Pink:'#ff70aa', Rose:'#de185c',
  Brown:'#814528', Tan:'#c79968', White:'#ffffff', Silver:'#c6cbd3', Gray:'#78818e', Black:'#303239',
};
export const sizes = { trimmer:[11,10], activeBuzzer:[11,7], passiveBuzzer:[11,7], button:[6,7], rgb:[11.5,5], sonar:[23,17], servo:[23,20], lcd:[55,19], halfboard:[42,28],fullboard:[83,28],breadboard:[24,19], uno: [41,28], resistor: [14,7], led: [11,8] };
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

export const trimmerPins=['POT 1','POT W','POT 3'];
trimmerPins.forEach((id,i)=>sockets.push({part:'trimmer',id,x:(i-1)*8,y:7,z:i===1?8:0}));

export const buzzerTypes=['activeBuzzer','passiveBuzzer'] as const;
export function isBuzzer(key:string) {
  const kind=kindOf(key);
  return kind==='activeBuzzer'||kind==='passiveBuzzer';
}
export function buzzerPins(key:string) {
  const prefix=kindOf(key)==='activeBuzzer'?'ABZ':'PBZ';
  return ['+','−'].map(sign=>pin(key,prefix+' '+sign));
}
for(const part of buzzerTypes) buzzerPins(part).forEach((id,i)=>
  sockets.push({part,id,x:i?8.9:-8.9,y:7,z:0}));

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
export const lcdFlipHeight=20.2;
export function socketPoint(base:Point,s:Socket) {
  const flipped=base.flipped && kindOf(s.part)==='lcd';
  return {...worldPoint(base,flipped?{x:-s.x,z:s.z}:s),y:flipped?lcdFlipHeight-s.y:s.y};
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
  return id.replace(/^(BB[HF]?|SERVO|SONAR|POT|ABZ|PBZ|RGB|SW|LCD|LED|R1)/,prefix=>(prefix==='R1'?'R':prefix)+n);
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

export function worldPoint(base:Point,p:Point) {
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

export function available(layout:Layout,s:Socket) {
  const part=layout.parts[s.part];
  if(!part || part.hidden || part.holes) return false;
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
  if(isBuzzer(key)) return [{...p,r:6}];
  if(kindOf(key)==='led') return [{...p,r:2.52}];
  if(kindOf(key)==='rgb') return [{...p,r:2.68}];
  const rect=(w:number,h:number)=>p.turn && p.turn%2?{...p,w:h,h:w}:{...p,w,h};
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
  const offsets=leadPatterns[kind].map(([x,z])=>spin(x,z,turn-(board.turn??0)));
  const pairs=[];
  const grid=grids.get(kindOf(boardKey))!;
  for(const left of grid.values()) {
    const contacts=offsets.map(({x,z})=>grid.get(coordinate(left,x,z)));
    if(!contacts.every(contact=>contact!==undefined)) continue;
    const right=contacts.at(-1)!;
    const center=worldPoint(board,{x:(left.x+right.x)/2,z:(left.z+right.z)/2});
    const d=Math.hypot(point.x-center.x,point.z-center.z);
    if(d<=6) pairs.push({contacts,center,d});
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
    const parts={...layout.parts,[key]:{...componentValues(layout.parts[key]),...center,turn,holes:pins}};
    const trial={...layout,parts};
    if(layout.wires.some(w=>[w.a,w.b].some(id=>id.startsWith('BB') && !available(trial,byId.get(id)!)))) continue;
    return {...layout,parts,wires:layout.wires.filter(w=>[w.a,w.b].every(id=>byId.get(id)?.part!==key))};
  }
}

function componentValues(part:Point|undefined) {
  return {
    ...(part?.wiper!==undefined?{wiper:part.wiper}:{}),
    ...(part?.ledColor!==undefined?{ledColor:part.ledColor}:{}),
    ...(part?.resistance!==undefined?{resistance:part.resistance}:{}),
  };
}

export function place(layout:Layout,key:string,point:Point,turn=layout.parts[key]?.turn??0):Layout|undefined {
  const part=kindOf(key);
  const old=layout.parts[key];
  const board=boardAt(layout,point);
  if(isMountable(part) && board) return mount(layout,key,point,board,turn,false);
  const [w,h]=boundsOf(key,turn);
  if(Math.abs(point.x)+w>240 || Math.abs(point.z)+h>165) return;
  const next={...layout.parts};
  for(const id in next) {
    const p=next[id];
    if(id===key || p.hidden || p.holes) continue;
    const [ow,oh]=boundsOf(id,p.turn);
    if(Math.abs(p.x-point.x)<w+ow+1 && Math.abs(p.z-point.z)<h+oh+1) return;
  }
  next[key]={...componentValues(old),x:point.x,z:point.z,turn,...(old?.flipped?{flipped:true}:{})};
  if(isBoard(part) && old) for(const k in next) {
    const p=next[k];
    if(p.holes && byId.get(p.holes[0])?.part===key) {
      const delta=turn-(old.turn??0);
      const offset=spin(p.x-old.x,p.z-old.z,delta);
      next[k]={...p,x:point.x+offset.x,z:point.z+offset.z,turn:((p.turn??0)+delta+4)%4};
    }
  }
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
  // A breadboard and the parts seated in it move and undo as a group.
  for(const [id,p] of Object.entries(next)) {
    if(p.holes && byId.get(p.holes[0])?.part===key) removed.add(id);
  }
  for(const id of removed) {
    if(parts.includes(id as Part)) next[id]={x:0,z:0,hidden:true};
    else delete next[id];
  }
  const wires=layout.wires.filter(w=>[w.a,w.b].every(id=>!removed.has(byId.get(id)!.part)));
  return {...layout,parts:next,wires};
}

export function emptyBench():Layout {
  return {parts:Object.fromEntries(parts.map(key=>[key,{x:0,z:0,hidden:true}])),wires:[]};
}

export function parseBench(value:unknown):Layout {
  const invalid=()=>{throw new Error('The project contains an invalid circuit layout.');};
  const saved=value as Layout;
  try {
    if(!saved || !saved.parts || Array.isArray(saved.parts) || typeof saved.parts!=='object' || !Array.isArray(saved.wires)) return invalid();
    if([saved,...saved.wires].some(item=>item.flat!==undefined && typeof item.flat!=='boolean')) return invalid();
    if(parts.some(k=>!saved.parts[k]) || Object.keys(saved.parts).some(k=>!/^(trimmer|activeBuzzer|passiveBuzzer|button|rgb|sonar|servo|lcd|uno|breadboard|halfboard|fullboard|led|resistor)([2-9]|[1-9]\d+)?$/.test(k))) return invalid();

    for(const key in saved.parts) {
      const p=saved.parts[key];
      if(p.wiper!==undefined && (kindOf(key)!=='trimmer'||!Number.isFinite(p.wiper)||p.wiper<0||p.wiper>100)) return invalid();
      if(p.ledColor!==undefined && (kindOf(key)!=='led' || !Object.hasOwn(ledProfiles,p.ledColor))) return invalid();
      if(p.resistance!==undefined && (kindOf(key)!=='resistor' || !resistanceBands(p.resistance))) return invalid();
      if(p.flipped!==undefined && (typeof p.flipped!=='boolean' || kindOf(key)!=='lcd')) return invalid();
      if(p.turn!==undefined && ![0,1,2,3].includes(p.turn)) return invalid();
      if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||(p.holes!==undefined && (!Array.isArray(p.holes) || !isMountable(kindOf(key)) || p.holes.length!==leadPatterns[kindOf(key) as keyof typeof leadPatterns].length || new Set(p.holes).size!==p.holes.length))) return invalid();
    }
    const valid=new Set(getSockets(saved).map(s=>s.id));
    for(const p of Object.values(saved.parts)) {
      if(!p.holes) continue;
      const board=byId.get(p.holes[0])?.part;
      if(!board || !isBoard(board) || p.holes.some(id=>!valid.has(id)||byId.get(id)?.part!==board)) return invalid();
    }
    const ends=saved.wires.flatMap(w=>[w.a,w.b]);
    if(new Set(ends).size!==ends.length) return invalid();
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

function storedBench(key:string) {
  try {
    const json=localStorage.getItem(key);
    return json?parseBench(JSON.parse(json)):undefined;
  } catch { return undefined; }
}

export function restoreBench():Layout {
  return storedBench(benchKey)??initial;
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

export function lcdExample():Layout {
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
