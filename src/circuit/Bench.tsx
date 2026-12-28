import {isLogic,logicChips,partNumber} from '../electronics/logicIC.ts';
import {singleGateProbe} from './logicProbe.ts';
import {selectionSet,transformSelection,duplicateSelection,groupSelection,dragDelta,removeSelection,detachCarrier} from './selection.ts';
import {extendBreadboard,snapBreadboard} from './breadboardJoin.ts';
import {isBreadboard,separateBreadboard,removePart,resizeResistor,fitsDiode,fitsLeadChange} from './bench.ts';
import {hasLeads,leadTypes} from './freeLeads.ts';
import {connectedNet} from '../electronics/dc.ts';
import {editProbe,localPoint,fitsMat,placeNear,sdPins,stackPart,topOf,supports} from './bench.ts';
import {matLabel,matOptions,matPoint,insideMat,type MatSize} from './mat.ts';
import {perfKind} from './perfboard.ts';
import {SolderEditor} from './SolderEditor.tsx';
import {Grid2X2,Check,CircuitBoard} from 'lucide-react';
import {fitDrivetrain} from '../robotics/car.ts';
import {avrName,channelName,channelStride,signals,type BoardDrive} from '../boards/boardSignals.ts';
import {addArmSupply,armKeys,jointNames} from '../robotics/robotArm.ts';
import {boardFor} from '../editor/sketchTabs.ts';
import {withDrive,type EspDrive} from '../boards/esp/espDrive.ts';
import {isCarrier,headerBoards} from '../boards/esp/espPins';
import {CameraMonitor,LiveCamera,type CameraControls,type LiveBoard} from '../boards/esp/CameraMonitor';
import {accessory,boardAt,hasWiredLeads} from './bench';
import {plugConflict} from './flatWires.ts';
import {EspMonitor} from '../boards/esp/EspMonitor';
import { useMemo, useEffect, useRef, useState } from 'react';
import { CodeXml, ArrowUp, GripVertical, Box, ChevronDown, Maximize, Minus, Plus, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { PowerMonitor } from './PowerMonitor';
import { stepSeconds, type Charge } from '../electronics/powerParts';
import { worldPoint,isChassis,deckAt,deckTop,boundsOf,isHolder,isBuzzer,colors, setWireHeight, nudgePart, rotatePart, place, snapMount, available, net, byId, parts, initial, kindOf, nextId, getSockets, isBoard, isMountable, rgbChannels, type Layout, type Point } from './bench';
import {sonarRange} from '../electronics/digital.ts';
import type {LcdFrames} from '../electronics/lcd.ts';
import { solveDC } from '../electronics/dc';
import {Instruments,type Leads,type Lead,type Tool} from './Instruments';
import { servoTarget } from '../electronics/servo.ts';
import { defaultOhms,ledLimits,ledProfile,resistorPackage,resistorPackages } from '../electronics/componentValues.ts';
import { LedColorField,ResistorValueField,WireColors } from './PartSettings.tsx';
import { buzzerStates,type Tones } from '../electronics/buzzer';
import { useBuzzerAudio } from '../audio/useBuzzerAudio';
import {useServoAudio} from '../audio/useServoAudio';
import { createBench } from './scene/benchScene';
import {turnScrew,type ScrewDrag} from './scene/vrefScrew.ts';
import './bench.css';
import { ComponentLibrary, useCatalog } from './ComponentLibrary';
import {SensorMonitor} from './SensorMonitor';
import {isBareSensor,isSensor} from '../electronics/sensors.ts';
import {TransistorMonitor} from './TransistorMonitor';
import {isTransistor} from '../electronics/transistors';
import {catalogItem,deviceLabel,partName,thumbnail,type Item,isDiodePreset,diodePresets} from './componentCatalog';
import {Copy, Ellipsis, Hand, MousePointer2, Orbit, PanelLeftOpen, Redo2, Spline, Star} from 'lucide-react';
import './circuit-ui.css';

type Drag = {x:number;y:number;id:number;moved?:boolean} & (
  {probe:string;bend?:{slot:number;replace:boolean};height:number;origin:Point;result?:Layout} |
  {dial:string; initial:number; changed?:boolean; screw?:ScrewDrag} |
  {part:string; origin:Point; result?:Layout; blocked?:string; joining?:boolean} | {start:string;index:number} |
  {index:number; height:number; slot:number; replace:boolean; result?:Layout}
);

// Nearest first so drag previews stop at the first usable spot.
const dropOffsets=Array.from({length:61*55},(_,i)=>({dx:(Math.floor(i/55)-30)*5,dz:(i%55-27)*5}))
  .sort((a,b)=>a.dx*a.dx+a.dz*a.dz-b.dx*b.dx-b.dz*b.dz);

export default function Bench({confirmAction,saveProject,cameras,cameraControl,tracks,muteTracks,openSketch,feedback,layout,setLayout,avrKey,pullups,tx,rx,esp,buttons,tones,pwm,drives,servoPulseUs,frames,outputs,driven,running,starting,workerFor,dc,power,reportDigital,reportIssue,library,inspector,onPanel,onSnapshot}:{
  confirmAction:import('../app/ConfirmAction').ConfirmAction;
  saveProject?:(as:boolean,circuit:Layout)=>Promise<string>;
  cameras?:LiveBoard[];
  cameraControl?:(key:string)=>CameraControls|undefined;
  tracks:Record<string,string>;muteTracks:(muted:boolean)=>void;
  openSketch:(key:string)=>void;
  feedback:{current:import('../boards/esp/espFirmware.ts').BenchFeedback|undefined};
  layout:Layout;avrKey?:string;tx?:boolean;rx?:boolean;pullups?:number;esp?:EspDrive;buttons:{current:ReadonlySet<string>};setLayout:(next:Layout)=>void;
  tones?:Tones;
  pwm?:Record<number,number>;drives?:BoardDrive[];
  servoPulseUs?:Record<number,number>;frames?:LcdFrames;
  outputs:number;running:boolean;starting:boolean;workerFor:(key:string)=>Worker|undefined;library:boolean;inspector:'all'|'part'|'';onPanel:(panel:'all'|'part'|'library'|'')=>void;
  onSnapshot:(image:string)=>void;driven:number;dc:boolean;power:()=>void;reportDigital:(used:boolean)=>void;reportIssue:(message:string)=>void;
}) {
  const catalog=useCatalog();
  const [toolsOpen,setToolsOpen]=useState(false);
  const [instrument,openInstrument]=useState<Tool>();
  const [leads,setLeads]=useState<Leads>({a:'',b:'',com:''});
  const [picking,pick]=useState<Lead>();
  function chooseInstrument(tool?:Tool){pick(undefined);openInstrument(tool);}
  const toolsLabel=toolsOpen?'Hide circuit tools':'Show circuit tools';
  const [menu,setMenu]=useState<'more'|'view'|'mat'|''>('');
  const matSize=layout.matSize??'full';
  function chooseMat(size:MatSize){
    setMenu('');
    if(!fitsMat(layout,size)){
      tell('Move parts and wire bends closer together or choose a larger mat.');
      return;
    }
    if(size===matSize)scene.current?.showMat();
    else apply({...layout,matSize:size});
    setZoom(scene.current?.zoomPercent()??100);
    tell('');
  }
  const [pan,setPan]=useState(false);
  const [zoom,setZoom]=useState(100);
  function fitView(top=false){
    scene.current?.fit(top);
    setZoom(100);
  }
  function zoomBy(factor:number){
    const engine=scene.current;
    if(!engine)return;
    engine.zoom(factor);
    setZoom(engine.zoomPercent());
  }
  const [future,setFuture]=useState<Layout[]>([]);
  const [adding,add]=useState<Item>();
  const [ghost,setGhost]=useState<Point>();
  const [placement,setPlacement]=useState<''|'ready'|'blocked'|'join'>('');
  const [context,setContext]=useState<{left:number;top:number}>();
  const rightDown=useRef<{x:number;y:number}|null>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const scene=useRef<ReturnType<typeof createBench> | null>(null);
  const [obstruction,setObstruction]=useState<string>();
  const [blocked,setBlocked]=useState('');
  useEffect(()=>{
    const timer=setInterval(()=>{
      const state=scene.current?.motionState();
      setBlocked(state?.atEdge?'Reached mat edge':state?.collision?'Chassis blocked by obstacle':'');
      setObstruction(state?.armContacts.values().next().value);
    },250);
    return ()=>clearInterval(timer);
  },[]);
  const [history,setHistory]=useState<Layout[]>([]);
  const [solid,setSolid]=useState(false);
  const [color,setColor]=useState(colors.Red);
  const [pending,setPending]=useState('');
  const [selection,selectOne]=useState<number|string>(-1);
  const [chosen,setChosen]=useState<string[]>([]);
  function select(value:number|string,source=layout){
    selectOne(value);
    setChosen(typeof value==='string'?[...selectionSet(source,[value])]:[]);
  }
  const selected=typeof selection==='number'?selection:-1;
  const [solderBoard,setSolderBoard]=useState('');
  const boardsToSolder=Object.keys(layout.parts).filter(k=>!layout.parts[k].hidden&&perfKind(k));
  const selectedPart=typeof selection==='string'?selection:'';
  const selectedWire=layout.wires[selected];
  const [spacing,setSpacing]=useState<{crossings:number;overlaps:number}>();
  const monitorList=useRef<HTMLElement>(null);
  const focus=inspector==='part'?selectedPart:'';
  const showInspector=inspector==='all'||!!focus;
  const accepts=(key:string)=>!focus||focus===key||layout.parts[focus]?.host===key;
  const relevant=({key}:{key:string})=>accepts(key);
  useEffect(()=>{if(monitorList.current)monitorList.current.scrollTop=0},[focus]);
  useEffect(()=>{if(inspector==='part'&&!selectedPart)onPanel('')},[inspector,selectedPart]);
  const wireFlat=selectedWire?.flat??layout.flat??selectedWire?.solid??false;
  const selectedProperties=layout.parts[selectedPart];
  const breadboard=isBreadboard(selectedPart);
  const clipped=breadboard&&!!selectedProperties?.clips?.length;
  const joinedHint='Breadboards joined · Use jumpers to connect their circuits';
  const selectedKind=selectedPart?kindOf(selectedPart):undefined;
  const resistorBody=selectedKind==='resistor'?resistorPackage(selectedProperties.resistorWatts):undefined;
  const halfTurn=selectedProperties?.holes&&selectedKind&&(isLogic(selectedKind)||isTransistor(selectedKind)||isBareSensor(selectedKind)||isCarrier(selectedKind)||selectedKind==='oled'||selectedKind==='oledSpi'||selectedKind==='dfPlayer'||selectedKind==='sdModule');
  const moveAsGroup=(key:string)=>chosen.length>1&&!chosen.every(id=>id===key||layout.parts[id]?.reader===key);
  const mounted=selectedPart && Object.values(layout.parts).some(p=>p.holes && byId.get(p.holes[0])?.part===selectedPart);
  const [notice,tell]=useState('');
  const [guide,guideTo]=useState<string[]>([]);
  const [hover,highlight]=useState('');

  const [status,setStatus]=useState('Loading models…');
  const [test,setTest]=useState(false);
  // A finger, mouse and keyboard can hold separate switches, or the same one.
  const [held,setHeld]=useState<ReadonlyMap<number|string,string>>(new Map());
  const [latched,setLatched]=useState<ReadonlySet<string>>(new Set());
  const pressed=useMemo(()=>new Set([...held.values(),...latched]),[held,latched]);
  function latchButton(key:string,down:boolean){
    setLatched(previous=>{
      const next=new Set(previous);
      if(down)next.add(key);else next.delete(key);
      return next;
    });
  }
  const [manual,setDistances]=useState<Record<string,number|null>>({});
  const [observed,observe]=useState<Record<string,number|null>>({});
  const env=layout.physics??{};
  const distances=env.sonar?observed:manual;
  useEffect(()=>{
    if(!env.sonar)return;
    const timer=setInterval(()=>{
      const next:Record<string,number|null>={};
      for(const [id,p] of Object.entries(layout.parts))if(!p.hidden&&kindOf(id)==='sonar')
        next[id]=scene.current?.obstacleDistance(id)??null;
      observe(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);
    },120);
    return ()=>clearInterval(timer);
  },[layout.parts,env.sonar]);
  function environment(patch:NonNullable<Layout['physics']>){
    const next={...layout,physics:{...env,...patch}};
    if(next.physics.light===undefined)delete next.physics.light;
    setFuture([]);setLayout(next);scene.current?.update(next);
  }
  function contact(source:number|string,key?:string) {
    setHeld(previous=>{
      if(previous.get(source)===key)return previous;
      const next=new Map(previous);
      if(key)next.set(source,key);else next.delete(source);
      return next;
    });
  }
  function switchHandlers(key:string):React.ButtonHTMLAttributes<HTMLButtonElement>{
    const release=(e:React.PointerEvent)=>contact(e.pointerId);
    return {
      onPointerDown:e=>{
        if(e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        contact(e.pointerId,key);
      },
      onLostPointerCapture:release,onPointerUp:release,onPointerCancel:release,
      onKeyDown:e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();contact(key,key)}},
      onKeyUp:e=>{if(e.key===' '||e.key==='Enter')contact(key)},
      onBlur:()=>contact(key),
    };
  }
  const [previewAngles,previewServo]=useState<Record<string,number>>({});
  const drag=useRef<Drag|null>(null);
  function releaseButton(pointer:number) {
    if(!held.has(pointer))return;
    contact(pointer);
    tell('');
  }
  useEffect(()=>{
    const release=()=>{setHeld(new Map());tell('')};
    window.addEventListener('blur',release);
    return ()=>window.removeEventListener('blur',release);
  },[]);
  const sockets=useMemo(()=>getSockets(layout).filter(s=>!layout.parts[s.part].hidden),[layout.parts]);
  const probeSockets=useMemo(()=>sockets.filter(s=>!layout.parts[s.part].holes||s.id.includes('ICSP')),[sockets]);
  useEffect(()=>{
    if(!instrument)return;
    const ids=new Set(probeSockets.map(s=>s.id));
    setLeads(old=>{
      const next={...old};
      for(const key of ['a','b','com'] as const)if(!ids.has(next[key]))next[key]='';
      return old.a===next.a&&old.b===next.b&&old.com===next.com?old:next;
    });
  },[instrument,probeSockets]);
  const marks=useMemo(()=>instrument?new Set([leads.a,leads.com,instrument==='Oscilloscope'?leads.b:'']):new Set<string>(),[instrument,leads]);
  const [failed,setFailed]=useState<Set<string>>(()=>{
    try {
      const ids:string[]=JSON.parse(localStorage.getItem('pinflow.failedLEDs')||'[]');
      return new Set(ids.filter(id=>{
        const part=id.split(':')[0];
        return layout.parts[part]&&!layout.parts[part].hidden&&['led','rgb'].includes(kindOf(part));
      }));
    } catch {return new Set();}
  });
  const [bursts,setBursts]=useState<string[]>([]);
  useEffect(()=>{
    try {localStorage.setItem('pinflow.failedLEDs',JSON.stringify([...failed].filter(id=>['led','rgb'].includes(kindOf(id.split(':')[0])))));} catch { /* memory only */ }
  },[failed]);
  useEffect(()=>{
    if(!bursts.length) return;
    const handle=setTimeout(()=>setBursts([]),600);
    return ()=>clearTimeout(handle);
  },[bursts]);
  const powered=running||test;
  useEffect(()=>{
    reportDigital(Object.keys(layout.parts).some(k=>!layout.parts[k].hidden&&(isLogic(kindOf(k))||['nano','mega','lcd','oled','oledSpi','servo','sonar','button','trimmer'].includes(kindOf(k)))) || layout.wires.some(w=>[w.a,w.b].some(id=>/^(U\d+ )?(?:D\d+|A[0-5])$/.test(id))));
  },[layout,reportDigital]);
  const [storedCharge,setCharge]=useState<Charge>({});
  // Start relays on NC. Advance contacts only after one accepted solver step.
  const charge=useMemo(()=>{
    const state={...storedCharge};
    for(const [id,p] of Object.entries(layout.parts))
      if(!p.hidden&&kindOf(id)==='relay')state[id+':contact']??=0;
    return state;
  },[layout,storedCharge]);
  useEffect(()=>{
    buttons.current=pressed;
    return ()=>{buttons.current=new Set();};
  },[buttons,pressed]);
  const avr=useMemo(()=>avrKey?{key:avrKey,firmware:running&&!dc,pullups}:undefined,[avrKey,running,dc,pullups]);
  const result=useMemo(()=>solveDC(withDrive(layout,esp),test&&!running?0x3fff:outputs,test&&!running?0x3fff:driven,failed,frames,pressed,distances,charge,undefined,esp,avr,drives,pwm),
    [layout,esp,avr,drives,pwm,test,running,outputs,driven,failed,frames,pressed,distances,charge]);
  const linked=useMemo(()=>hover&&!adding&&!pending?connectedNet(result.links,hover):undefined,[hover,adding,pending,result.links]);
  const visibleSockets=useMemo(()=>sockets.filter(s=>!isBoard(s.part)||s.id===hover||s.id===pending||
    marks.has(s.id)||guide.includes(s.id)||linked?.has(net(s.id))),[sockets,linked,hover,pending,guide,marks]);
  useEffect(()=>{scene.current?.positionLabels()},[visibleSockets,status,focus,adding,pending,running,inspector,library]);
  // Mounted boards expose their GPIO names at the free holes of each strip.
  const stripNames=useMemo(()=>{
    const names=new Map<string,string>();
    for(const r of result.esp) for(const pin of r.contacts) if(pin.hole) names.set(net(pin.hole),pin.id);
    for(const {key,kind} of result.logicICs)layout.parts[key].holes?.forEach((hole,i)=>{
      const n=logicChips[kind].leads[i],id=net(hole);
      const label=key.toUpperCase()+' · '+n+' '+logicChips[kind].names[n];
      names.set(id,names.has(id)?names.get(id)+' / '+label:label);
    });
    return names;
  },[result.esp,result.logicICs,layout.parts]);
  useEffect(()=>{
    feedback.current={distances,charge,failed};
    return ()=>{feedback.current=undefined;};
  },[distances,charge,failed,feedback]);
  const nextCharge=useRef<Charge>({});
  const armUpgrade=useMemo(()=>addArmSupply(layout),[layout]);
  const dynamic=Object.keys(result.charges).length>0||result.servos.length>0||result.devices.some(r=>r.kind==='relay');
  const motion=useRef(new Map<string,number>());

  useEffect(()=>{
    if(!powered || !dynamic) {
      setCharge(old=>Object.keys(old).length?{}:old);
      return;
    }
    const timer=setInterval(()=>setCharge(old=>{
      const next={...nextCharge.current};
      const motionState=scene.current?.motionState();
      if(motionState){
        for(const i of motionState.armContacts.keys())next[armKeys[i]+':contact']=1;
        motionState.torque.forEach((v,i)=>next[armKeys[i]+':torque']=v);
        if(motionState.road)next[motionState.road+':blocked']=Number(motionState.collision);
      }
      for(const [id,target] of motion.current)next[id+':moving']=Number(scene.current?.servoAngle(id)!==target);
      if(Object.keys(old).length===Object.keys(next).length &&
        Object.keys(next).every(k=>Math.abs(old[k]-next[k])<(k.endsWith(':mah')?1e-10:1e-6))) return old;
      return next;
    }),stepSeconds*1000);
    return ()=>clearInterval(timer);
  },[powered,dynamic]);
  const buzzers=useMemo(()=>buzzerStates(result,running,dc?{}:tones??{},(pin,high)=>{
    if(drives){
      const n=pin%channelStride;
      const next=drives.map((b,i):BoardDrive=>i!==Math.floor(pin/channelStride)?b:b.esp
        ?{...b,esp:{...b.esp,gpio:{...b.esp.gpio,[n]:high?'high':'low'}}}
        :n>=32?{...b,extended:b.extended?.map((v,i)=>i===n-32?high?2:1:v)}:{...b,outputs:high?b.outputs|(1<<n):b.outputs&~(1<<n)});
      return solveDC(layout,outputs,driven,failed,frames,pressed,distances,charge,undefined,esp,avr,next);
    }
    const fromEsp=esp && pin<64;
    const mask=1<<(pin%64);
    const state=fromEsp?withDrive(layout,{...esp,gpio:{...esp.gpio,[pin]:high?'high':'low'}}):withDrive(layout,esp);
    return solveDC(state,fromEsp?outputs:high?outputs|mask:outputs&~mask,driven,failed,frames,pressed,distances,charge,undefined,esp,avr);
  }),
    [result,running,dc,tones,esp,avr,layout,outputs,driven,failed,frames,pressed,distances,charge]);
  const sound=useBuzzerAudio(buzzers);
  useEffect(()=>muteTracks(sound.muted),[muteTracks,sound.muted]);

  const rgbParts=Object.keys(layout.parts).filter(key=>kindOf(key)==='rgb'&&!layout.parts[key].hidden);
  const buttonParts=Object.keys(layout.parts).filter(key=>kindOf(key)==='button'&&!layout.parts[key].hidden);
  const testing=powered && !!buttonParts.length && !!result.logicICs.length && !pending && !adding && !selectedWire;
  const showSwitches=testing && chosen.length<=1 && (!selectedKind||selectedKind==='button'||isLogic(selectedKind));
  const probe=useMemo(()=>testing?singleGateProbe(layout,selectedPart):undefined,[testing,layout,selectedPart]);
  const measured=probe&&result.logicICs.find(ic=>ic.key===probe.key);
  const lampReadings=useMemo(()=>{
    const readings=result.readings;
    const pwmPins=Object.keys(pwm??{});
    if(!pwmPins.length || !readings.length) return readings;
    const highMask=pwmPins.reduce((mask,pin)=>esp&&Number(pin)<64?mask:mask|(1<<(Number(pin)%64)),outputs);
    const peakDrives=drives?.map((b,i)=>b.esp?b:{...b,outputs:pwmPins.reduce((mask,id)=>
      Math.floor(Number(id)/channelStride)===i?mask|(1<<(Number(id)%channelStride)):mask,b.outputs)});
    const contacts=drives?.flatMap((b,i)=>signals(b,i).contacts);
    const peak=peakDrives?solveDC(layout,outputs,driven,failed,frames,pressed,distances,charge,undefined,esp,avr,peakDrives):esp&&!avr?result:solveDC(withDrive(layout,esp),highMask,driven,failed,frames,pressed,distances,charge,undefined,esp,avr);
    if(peak.fault) return readings;
    return peak.readings.map((reading,i)=>{
      const pin=/^(?:NANO\d* )?D(\d+)$/.exec(reading.source??'');
      const gpio=esp?result.esp.find(r=>r.key===esp.key)?.contacts.find(c=>c.id===reading.source)?.gpio:undefined;
      const channel=contacts?.find(c=>c.id===reading.source)?.channel;
      const duty=channel!==undefined?pwm?.[channel]:drives?undefined:gpio!==undefined?pwm?.[gpio]:pin?pwm?.[(esp?64:0)+Number(pin[1])]:undefined;
      return duty===undefined?readings[i]:{...reading,ma:reading.ma*duty};
    });
  },[result,layout,outputs,driven,failed,frames,pressed,distances,charge,pwm,avr,esp]);

  const rgbReadings=useMemo(()=>lampReadings.filter(reading=>reading.channel),[lampReadings]);
  const lights=useMemo(()=>lampReadings.filter(reading=>!reading.channel),[lampReadings]);
  const wasPowered=useRef(false);
  useEffect(()=>{
    if(wasPowered.current && !powered) {
      setHeld(new Map());
      setLatched(new Set());
      tell('');
      previewServo(Object.fromEntries(result.servos.map(({key})=>[key,scene.current?.servoAngle(key)??90])));
    }
    wasPowered.current=powered;
  },[powered,result.servos]);
  const servoCommands=useMemo(()=>{
    const commands=new Map<string,number>();
    if(!running || dc || !servoPulseUs) return commands;
    for(const servo of result.servos) {
      if(servo.pin===undefined)continue;
      const width=servoPulseUs[servo.pin];
      if(width!==undefined) commands.set(servo.key,servoTarget(width,esp?.servoRanges?.[servo.pin]));
    }
    return commands;
  },[result.servos,servoPulseUs,running,dc,esp]);
  useEffect(()=>{
    const targets=powered?servoCommands:new Map(result.servos.map(({key})=>[key,previewAngles[key]??90]));
    scene.current?.driveServos(targets,powered?new Map(result.servos.map(s=>[s.key,s.speed])):undefined);
    motion.current=servoCommands;
    const state={...result.charges};
    for(const s of result.servos){
      state[s.key+':signal']=Number(servoCommands.has(s.key));
      state[s.key+':supply']=s.volts;
    }
    nextCharge.current=state;
  },[result,servoCommands,previewAngles,powered,status]);
  const servoSound=useServoAudio(result.servos.length>0,running&&!dc&&!result.fault);
  const unusedServoPins=running && !dc && servoPulseUs
    ? Object.keys(servoPulseUs).filter(pin=>!result.servos.some(servo=>servo.pin===Number(pin))).map(pin=>channelName(Number(pin),drives))
    : [];
  const espIssue=powered?result.esp.find(r=>r.issue)?.issue:'';
  useEffect(()=>scene.current?.espLamps(result.esp,powered,avrKey,tx,rx,drives),[result.esp,powered,avrKey,tx,rx,status,drives]);
  const fault=powered?result.fault:'';
  const damage=failed.size?'Failed parts · '+[...failed].join(', '):'';
  useEffect(()=>{
    reportIssue(fault || espIssue || damage);
    return ()=>reportIssue('');
  },[reportIssue,fault,espIssue,damage]);
  const selectedLED=lights.find(l=>l.key===selectedPart);
  useEffect(()=>{
    if(!powered) return;
    const burned=[...lights,...rgbReadings].filter(l=>l.state==='Burned out'&&!failed.has(l.key));
    const trips=Object.keys(result.charges).filter(k=>k.endsWith(':burned')&&result.charges[k]===1)
      .map(k=>k.slice(0,-7)).filter(k=>!failed.has(k));
    if(burned.length||trips.length) {
      const keys=[...trips,...burned.map(l=>l.key)];
      setFailed(new Set([...failed,...keys]));
      setBursts([...new Set(burned.map(l=>l.part??l.key))]);
    }
  },[lights,rgbReadings,failed,powered,result.charges]);
  const lit=useMemo(()=>new Map(lights.filter(l=>powered && !fault && l.state==='On')
    .map(l=>[l.key,Math.min(1.3,Math.sqrt(l.ma/14))])),[lights,powered,fault]);
  const boardLit=!fault && (running?!!(outputs & 8192):test);

  useEffect(()=>{
    const fail=()=>setStatus('3D unavailable. Check WebGL and reload the app.');
    try {
      scene.current=createBench(canvas.current!,layout,()=>setStatus(''),fail,(key,speed)=>{
        if(motion.current.has(key))servoSound.move(key,speed);
      });
      scene.current.controls.addEventListener('change',()=>{
        highlight('');
        if(scene.current)setZoom(scene.current.zoomPercent());
      });
    }
    catch { fail(); }
    return ()=>{
      const engine=scene.current;
      if(engine)try{onSnapshot(engine.snapshot())}finally{engine.dispose()}
    };
  },[]);
  useEffect(()=>{ scene.current?.illuminate(!!boardLit,lit,failed,drives&&!fault?new Set(drives.filter(d=>d.outputs&8192).map(d=>d.key)):undefined,powered?result.uno.filter(b=>b.power).map(b=>b.key):[],drives); },[boardLit,lit,failed,status,layout,drives,fault,powered,result.uno]);
  useEffect(()=>{
    const levels=new Map<string,number[]>();
    if(powered && !fault) for(const reading of rgbReadings) {
      if(reading.state!=='On' || !reading.part || !reading.channel) continue;
      const channels=levels.get(reading.part)??[0,0,0];
      channels[rgbChannels.indexOf(reading.channel)]=reading.ma;
      levels.set(reading.part,channels);
    }
    scene.current?.paintRgb(levels);
  },[rgbReadings,powered,fault,status,layout]);
  useEffect(()=>scene.current?.peripheralLights(result.displays,result.players,powered),[result.displays,result.players,powered,status]);
  useEffect(()=>scene.current?.sensorLights(result.sensorReadings,powered),[result.sensorReadings,powered,status]);
  useEffect(()=>scene.current?.powerDevices(result.devices,powered),[result.devices,powered,status]);
  useEffect(()=>scene.current?.pressButtons(pressed),[pressed,status,layout]);
  useEffect(()=>scene.current?.display(result.bus,frames??{},powered),[result.bus,frames,powered,status]);
  useEffect(()=>{scene.current?.mark(chosen.length>1?chosen:selection)},[selection,chosen,status]);
  useEffect(()=>{
    setSpacing(selectedWire?scene.current?.wireSpacing(selected):undefined);
  },[layout,selected,selectedWire,status]);
  useEffect(()=>{
    const indices=new Set<number>();
    if(linked)layout.wires.forEach(({a},i)=>{if(linked.has(net(a)))indices.add(i)});
    scene.current?.highlightWires(indices);
  },[linked,layout.wires,status]);
  useEffect(()=>{if(running)setTest(false)},[running]);

  useEffect(()=>{scene.current?.panMode(pan)},[pan]);
  function cancel() {
    pick(undefined);
    setContext(undefined);setPlacement('');
    setMenu('');setPan(false);
    setHeld(old=>old.size?new Map():old);
    add(undefined);
    setGhost(undefined);
    if(canvas.current)canvas.current.style.cursor='';
    if(drag.current&&'probe' in drag.current)scene.current?.previewProbe(layout,drag.current.probe);
    drag.current=null;
    if(scene.current) {
      scene.current.controls.enabled=true;
      scene.current.update(layout);
    }
    setPending('');
    highlight('');
    guideTo([]);
    tell('');
    select(-1);
  }
  function redo(){
    if(future.length)apply(future[future.length-1],false,true);
  }
  function apply(next:Layout,undo=false,redoing=false) {
    const conflict=!undo&&!redoing&&plugConflict(next,layout);
    if(conflict){
      scene.current?.update(layout);
      tell(conflict);
      return false;
    }
    setFuture(old=>undo?[...old,layout]:redoing?old.slice(0,-1):[]);
    cancel();
    setHistory(old=>undo?old.slice(0,-1):[...old.slice(-39),layout]);
    const present=(key:string)=>next.parts[key]&&!next.parts[key].hidden;
    if([...failed].some(id=>!present(id.split(':')[0])))
      setFailed(new Set([...failed].filter(id=>present(id.split(':')[0]))));
    if([...latched].some(key=>!present(key))) setLatched(new Set([...latched].filter(present)));
    if(Object.keys(previewAngles).some(key=>!next.parts[key]||next.parts[key].hidden))
      previewServo(Object.fromEntries(Object.entries(previewAngles).filter(([key])=>next.parts[key]&&!next.parts[key].hidden)));
    setLayout(next);
    scene.current?.update(next);
    return true;
  }
  const sliding=useRef(false);
  function adjustDevice(key:string,patch:Partial<Point>,remember=true) {
    const next={...layout,parts:{...layout.parts,[key]:{...layout.parts[key],...patch}}};
    if(('probeOffset' in patch||'probeBends' in patch)&&!editProbe(layout,key,patch)){
      tell('Clear space for the probe first.');
      return;
    }
    if(patch.diode&&!fitsDiode(layout,key,patch.diode)){
      tell('Move the diode to make room for this larger package.');
      return;
    }
    if('leadBends' in patch){
      const conflict=plugConflict(next,layout);
      if(conflict||!fitsLeadChange(layout,key,patch)){
        tell(conflict||'Move this part to make room for its pins.');
        sliding.current=false;
        return;
      }
      tell('');
    }
    if(remember){setFuture([]);setHistory(old=>[...old.slice(-39),layout]);}
    setLayout(next);
    if(patch.tilt!==undefined)scene.current?.adjustTilt(next,key);
    else if(patch.lux===undefined && patch.setpoint===undefined) scene.current?.update(next);
    select(key);
  }
  function adjustDial(key:string,wiper:number,remember:boolean) {
    if(remember){setFuture([]);setHistory(old=>[...old.slice(-39),layout]);}
    const next={...layout,parts:{...layout.parts,[key]:{...layout.parts[key],wiper}}};
    setLayout(next);
    scene.current?.adjustDial(next,key);
    select(key);
  }
  function setPartOptions(options:Pick<Point,'ledColor'|'resistance'|'speakerOhms'>) {
    if(!selectedPart||!selectedProperties) return;
    apply({...layout,parts:{...layout.parts,[selectedPart]:{...selectedProperties,...options}}});
    select(selectedPart);
  }

  function remove(index:number) {
    if(index>=0) apply({...layout,wires:layout.wires.filter((_,i)=>i!==index)});
  }
  function rotate(step=1) {
    if(!selectedPart || drag.current) return;
    const next=moveAsGroup(selectedPart)?transformSelection(layout,chosen,0,0,step):rotatePart(layout,selectedPart,step);
    if(!next) {tell('No room to rotate · Move to a clear area');return;}
    if(!apply(next))return;
    selectOne(selectedPart);setChosen(chosen);
    const {turn,holes}=next.parts[selectedPart];
    const pins=holes ? ' · '+holeSummary(holes) : '';
    tell((turn??0)*90+'°'+pins+(holes && net(holes[0])===net(holes[1])?' · Same strip':''));
  }
  function deleteSelection() {
    if(selectedWire) remove(selected);
    else if(selectedPart){
      // The latches move together, but deleting one board keeps its neighbours.
      const next=clipped?removePart(layout,selectedPart):
        removeSelection(layout,chosen.length?chosen:[selectedPart]);
      if(!apply(next))return;
      if(Object.values(layout.parts).some(p=>p.deck===selectedPart))tell('Chassis removed. Parts and wiring kept.');
      else if(Object.values(layout.parts).some(p=>p.reader===selectedPart))tell('Reader removed. microSD card kept.');
    }
  }
  async function deleteAssembly(){
    const ids=selectionSet(layout,[selectedPart]);
    if(ids.size<2||!await confirmAction('Delete assembly?',
      'This removes all '+ids.size+' parts in this assembly and their connected wires.','Delete assembly'))return;
    apply(removeSelection(layout,ids,true));
  }
  function detach(){
    const next=detachCarrier(layout,selectedPart);
    if(!next){tell('Clear some space nearby to detach.');return;}
    if(apply(next))tell(isChassis(selectedPart)?'Chassis detached. Wiring kept.':'microSD ejected.');
  }
  function duplicate(){
    const result=duplicateSelection(layout,chosen);
    if(!result){tell('No clear space to duplicate');return;}
    if(!apply(result.layout))return;
    setChosen(result.keys);selectOne(result.keys.at(-1)??-1);
    tell('Duplicated components and internal wires');
  }
  function extend(){
    const result=extendBreadboard(layout,selectedPart);
    if(!result){tell('Clear space beside the breadboard or use a larger mat.');return;}
    if(!apply(result.layout))return;
    select(result.key,result.layout);
    tell(joinedHint);
    fitView();
  }
  function unclip(){
    const next=separateBreadboard(layout,selectedPart);
    if(!apply(next))return;
    select(selectedPart,next);
    tell('Breadboard detached · Drag it away to separate');
  }
  function occupied(id:string) {
    return layout.wires.findIndex(w=>w.a===id || w.b===id);
  }
  function connect(start:string,end:string,index:number) {
    const used=occupied(end);
    if(start===end || (used>=0 && used!==index)) {
      cancel();
      tell(start===end?'Choose a different socket.':end+' is occupied.');
      return;
    }
    const wires=[...layout.wires];
    const previous=wires[index];
    wires[index<0?wires.length:index]=previous
      ? {...previous,...(previous.a===start?{b:end}:{a:end})}
      : {a:start,b:end,color,...(solid?{solid:true}:{})};
    catalog.used('wire');
    if(!apply({...layout,wires}))return;
    select(index<0?wires.length-1:index);
    tell('');
  }
  function clickSocket(id:string) {
    if(picking){setLeads({...leads,[picking]:id});pick(undefined);return;}
    if(pending) connect(pending,id,-1);
    else if(occupied(id)>=0) {select(occupied(id));tell('Drag either plug to rewire.');}
    else {select(-1);setPending(id);tell('');}
  }

  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      // The camera keeps the scene mounted in Code and Blocks. It must
      // never consume their Undo, Delete or movement shortcuts.
      if(!canvas.current||canvas.current.closest('[hidden]')||solderBoard||document.querySelector('dialog[open]'))return;
      if(event.target instanceof Element&&event.target.closest('.components')&&
        (event.key.startsWith('Arrow')||event.key==='Escape'&&event.target.closest('input,[aria-expanded=true],.part-sort')))return;
      if(event.key==='Escape'&&!event.defaultPrevented) cancel();
      if(event.defaultPrevented || event.isComposing ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="textbox"]')))) return;
      if((event.ctrlKey||event.metaKey)&&selectedPart&&['d','g'].includes(event.key.toLowerCase())){
        event.preventDefault();
        if(event.repeat)return;
        if(event.key.toLowerCase()==='d')duplicate();
        else if(clipped&&!event.shiftKey)tell('Boards already joined · Use Detach to separate');
        else apply(groupSelection(layout,chosen,event.shiftKey));
        return;
      }
      if(selectedPart && !drag.current && !status && !event.altKey && !event.ctrlKey && !event.metaKey &&
        ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        const heading=scene.current?.controls.getAzimuthalAngle()??0;
        const a=['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].indexOf(event.key)-Math.round(heading/(Math.PI/2));
        const delta=worldPoint({x:0,z:0,turn:a},{x:2.54,z:0});
        const next=moveAsGroup(selectedPart)?transformSelection(layout,chosen,delta.x,delta.z):nudgePart(layout,selectedPart,event.key,heading);
        if(!next) {tell('No space in that direction');return;}
        if(!apply(next))return;
        selectOne(selectedPart);setChosen(chosen);
        const pins=next.parts[selectedPart].holes;
        tell(pins ? holeSummary(pins)+(net(pins[0])===net(pins[1])?' · Same strip':'') : 'Arrow keys to move');
        return;
      }
      if(selectedPart && event.key.toLowerCase()==='r' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        if(!event.repeat) rotate(event.shiftKey?-1:1);
        return;
      }
      if((event.key==='Delete' || event.key==='Backspace') && !drag.current && (selectedWire || selectedPart)) {
        event.preventDefault();
        event.stopPropagation();
        if(!event.repeat) deleteSelection();
        return;
      }
      if((event.ctrlKey||event.metaKey)&&['y','z'].includes(event.key.toLowerCase())&&(event.shiftKey||event.key.toLowerCase()==='y')){
        event.preventDefault();redo();return;
      }
      if((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==='z' && history.length) {
        event.preventDefault();
        apply(history[history.length-1],true);
      }
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });

  function holeSummary(holes?:string[]) {
    if(!holes) return;
    if(holes.length===6)return 'CS '+holes[0]+' → GND '+holes[5];
    if(holes.length<=4) return holes.join(' → ');
    const n=holes.length/2;
    return [0,n].map(i=>holes[i]+' – '+holes[i+n-1]).join(' · ');
  }
  function contactPlane(e:React.PointerEvent,offset=0){
    const engine=scene.current!;
    const top=engine.ground(e.nativeEvent,deckTop+offset);
    if(offset===8)for(const [key,p] of Object.entries(layout.parts)){
      if(!isBoard(key)||p.hidden||!p.rise)continue;
      const aim=engine.ground(e.nativeEvent,topOf(key,p));
      const [w,d]=boundsOf(key,p.turn);
      if(Math.abs(aim.x-p.x)<=w&&Math.abs(aim.z-p.z)<=d)return aim;
    }
    return deckAt(layout,top)?top:engine.ground(e.nativeEvent,offset);
  }
  function previewMount(key:string,e:React.PointerEvent,anchor?:Point) {
    const next=snapMount(layout,key,anchor??contactPlane(e,8));
    guideTo(next?.parts[key].holes??[]);
    return next;
  }
  function aimItem(item:Item,e:React.PointerEvent) {
    if(item==='wire') {
      highlight(scene.current!.snapSocket(e.nativeEvent,layout));
    } else {
      const {next,key,reason}=planDrop(item,e);
      guideTo(next?.parts[key].holes??[]);
      if(next?.parts[key].clips){
        scene.current?.update(next);
        setPlacement('join');
        tell('Release to join breadboards · Alt to place separately');
        return;
      }
      if(placement==='join')scene.current?.update(layout);
      setPlacement(next?'ready':'blocked');
      tell(reason??(next&&holeSummary(next.parts[key].holes))??'Ready to place');
    }
  }
  function stackUnder(key:string,e:React.PointerEvent,base?:string){
    if(!base||!layout.parts[base]||!supports(base,layout.parts[base]))return;
    if(isBoard(base)&&isMountable(kindOf(key)))return;
    const top=scene.current!.ground(e.nativeEvent,topOf(base,layout.parts[base]));
    // A hit on the side of a tall object projects outside its top face.
    // Drop on its centre in that case instead of sliding the part away.
    const parent=layout.parts[base];
    const [w,d]=boundsOf(base,parent.turn);
    const outside=Math.abs(top.x-parent.x)>w||Math.abs(top.z-parent.z)>d;
    return stackPart(layout,key,base,outside?parent:top);
  }
  function drop(item:Item,e:React.PointerEvent) {
    const engine=scene.current!;
    if(item==='wire') {
      const id=engine.snapSocket(e.nativeEvent,layout);
      if(id && occupied(id)<0) {clickSocket(id);add(undefined);}
      else tell('Start the jumper on a free socket.');
      return;
    }
    const {key,next,reason,large}=planDrop(item,e);
    setPlacement('');
    if(!next){if(placement==='join')engine.update(layout);tell(reason);return;}
    if(!apply(next))return;
    catalog.used(item);
    select(key,next);
    tell(next.parts[key].clips?joinedHint:partName(item)+' added');
    if(matSize==='full'&&large&&!next.parts[key].deck&&!next.parts[key].clips) fitView(!isChassis(item) && item!=='ttMotor' && item!=='wheel' && item!=='driver' && item!=='servo' && item!=='sonar' && !(item==='sdModule'&&next.parts[key].holes));
  }
  function planDrop(choice:Exclude<Item,'wire'>,e:React.PointerEvent){
    const item=isDiodePreset(choice)?'diode':choice;
    const engine=scene.current!;
    const key=nextId(layout,item);
    const source=isDiodePreset(choice)?{...layout,parts:{...layout.parts,[key]:{x:0,z:0,hidden:true,diode:diodePresets[choice]}}}:layout;
    const mount=engine.pickPart(e.nativeEvent);
    const attach=mount&&(layout.parts[mount]?.host??layout.parts[mount]?.reader??mount);
    const kit=attach&&((kindOf(attach)==='espCam'&&['camMb','ovLens','microSd'].includes(item))||
      (kindOf(attach)==='camMb'&&item==='espCam'))?attach:undefined;
    const reader=kit||item==='microSd'&&engine.uprightReaderAt(e.nativeEvent);
    const floor=engine.ground(e.nativeEvent);
    if(!reader&&!insideMat(matSize,floor)){
      return {key,reason:'Drop the part inside the cutting mat.'};
    }
    const target=contactPlane(e,8);
    const [halfWidth,halfDepth]=boundsOf(key);
    const point=reader?layout.parts[reader]:isChassis(item)?engine.ground(e.nativeEvent,deckTop):contactPlane(e);
    const joined=e.altKey?undefined:snapBreadboard(layout,key,point);
    let next=kit?place(layout,key,point):joined ?? snapMount(source,key,target) ?? stackUnder(key,e,mount) ??
      placeNear(source,key,matPoint(matSize,point,halfWidth,halfDepth));
    if(next&&isDiodePreset(choice))next={...next,parts:{...next.parts,[key]:{...next.parts[key],diode:diodePresets[choice]}}};
    const large=item==='mega'||item==='oled'||item==='oledSpi'||item==='dfPlayer'||item==='sdModule'||item==='speaker'||isChassis(item)||item==='wheel'||item==='ttMotor'||item==='driver'||isCarrier(item)||isHolder(item)||item==='buck'||item==='relay'||item==='sonar'||item==='servo'||item==='lcd'||item==='halfboard'||item==='fullboard';
    if(!next && (isCarrier(item)||item==='sdModule') && Object.entries(layout.parts).some(([k,p])=>{
      if(!isBoard(k) || p.hidden) return false;
      const [w,d]=boundsOf(k,p.turn);
      return Math.abs(p.x-target.x)<w && Math.abs(p.z-target.z)<d;
    })) {
      return {key,reason:item==='sdModule'?'Choose six free holes in one row, away from the power rails.':'Aim across the centre gap with '+headerBoards[item].left.length+' free columns.'};
    }
    if(!next && large && !mount) {
      // A standard board can exceed the initial viewport. Find the closest
      // clear work surface, then fit the camera to include the new board.
      const target=contactPlane(e);
      const frame=deckAt(layout,target);
      for(const {dx,dz} of dropOffsets){
        const trial=place(layout,key,{x:target.x+dx,z:target.z+dz},0,true);
        if(trial&&(!frame||trial.parts[key].deck===frame)){next=trial;break;}
      }
    }
    if(next){
      const reason=plugConflict(next,layout);
      return reason?{key,reason}:{key,next,large};
    }
    return {key,reason:isMountable(item)&&boardAt(layout,target)
      ?'No matching free holes. Move the part to an open row.'
      :'Choose an open spot on the mat.'};
  }
  function down(e:React.PointerEvent<HTMLDivElement>) {
    if(e.button===2)rightDown.current={x:e.clientX,y:e.clientY};
    if(status || e.button!==0 || drag.current || held.has(e.pointerId)) return;
    const engine=scene.current!;
    // Pointer capture prevents the browser from moving focus out of search.
    canvas.current?.focus({preventScroll:true});
    setMenu('');
    if(picking){
      const id=engine.snapSocket(e.nativeEvent,layout,'',-1,true);
      if(id){e.stopPropagation();e.preventDefault();clickSocket(id);}
      return;
    }
    if(pan)return;
    if(adding) {
      e.stopPropagation();
      drop(adding,e);
      return;
    }
    if(pending) {
      const end=engine.snapSocket(e.nativeEvent,layout,pending);
      if(end) {
        e.stopPropagation();
        e.preventDefault();
        connect(pending,end,-1);
      } else tell('Choose a free socket · Esc to cancel');
      return;
    }
    const target=engine.pick(e.nativeEvent);
    if(held.size && !(typeof target==='object' && 'button' in target))return;
    if(e.shiftKey){
      const part=typeof target==='string'&&layout.parts[target]?target:engine.pickPart(e.nativeEvent);
      if(part){
        const group=selectionSet(layout,[part]);
        const next=chosen.includes(part)?chosen.filter(k=>!group.has(k)):[...new Set([...chosen,...group])];
        setChosen(next);selectOne(next.at(-1)??-1);
        e.stopPropagation();e.preventDefault();
      }
      return;
    }
    if(target===undefined) {select(-1);tell('');return}
    e.stopPropagation();
    e.preventDefault();
    const start={x:e.clientX,y:e.clientY,id:e.pointerId};
    if(typeof target==='object' && 'meter' in target && target.meter) {
      adjustDevice(target.meter,{showInput:!layout.parts[target.meter].showInput});
      return;
    }
    if(typeof target==='object' && 'button' in target && target.button) {
      const key=target.button;
      const tactile=kindOf(key)==='button';
      // Leave the pinout in view while testing inputs on the circuit.
      if(!testing || !tactile)select(key.split(':')[0]);
      highlight('');
      if(tactile && (e.ctrlKey || e.metaKey || latched.has(key))){
        latchButton(key,!latched.has(key));
        tell('');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      contact(e.pointerId,key);
      tell(tactile?(showSwitches?'':key.toUpperCase()+' · Contacts closed'):key.split(':')[1]+' held');
      return;
    } else if(typeof target==='object' && 'probe' in target && target.probe) {
      const origin=engine.ground(e.nativeEvent,target.height);
      drag.current={...start,probe:target.probe,bend:target.bend,height:target.height,origin};
      canvas.current!.style.cursor='grabbing';
      select(target.probe);
      highlight('');
    } else if(typeof target==='object' && 'dial' in target && target.dial) {
      const initial=layout.parts[target.dial].wiper??(kindOf(target.dial)==='stepStick'?16:50);
      const face='face' in target?target.face:undefined;
      const screw=face?.angle!==undefined?{...face,value:initial}:undefined;
      drag.current={...start,dial:target.dial,initial,screw};
      if(face)canvas.current!.style.cursor='grabbing';
      select(target.dial);
      highlight('');
    } else if(typeof target==='object' && 'index' in target && target.index!==undefined) {
      setPending('');
      highlight('');
      drag.current={...start,...target};
      select(target.index);
    } else if(typeof target!=='string') return;
    else if(Object.hasOwn(layout.parts,target)) {
      drag.current={...start,part:target,origin:engine.ground(e.nativeEvent)};
      setPending('');
      const ids=selectionSet(layout,[target]);
      if(chosen.includes(target)&&chosen.length>1)selectOne(target);
      else {setChosen([...ids]);selectOne(target);}
    } else {
      const index=occupied(target);
      const wire=layout.wires[index];
      drag.current={...start,index,start:wire?(wire.a===target?wire.b:wire.a):target};
      select(index);
    }
    engine.controls.enabled=false;
    e.currentTarget.setPointerCapture(e.pointerId);
    tell('');
  }
  function move(e:React.PointerEvent<HTMLDivElement>) {
    if(status || held.has(e.pointerId)) return;
    const engine=scene.current!;
    if(picking){highlight(engine.snapSocket(e.nativeEvent,layout,'',-1,true));return;}
    const d=drag.current;
    if(d && d.id!==e.pointerId) return;
    if(d && Math.hypot(d.x-e.clientX,d.y-e.clientY)>=4)d.moved=true;
    if(d && 'probe' in d){
      if(!d.moved)return;
      const base=layout.parts[d.probe];
      const at=localPoint(base,engine.ground(e.nativeEvent,d.height));
      const from=localPoint(base,d.origin);
      const shift=(point:{x:number;z:number})=>({x:point.x+at.x-from.x,z:point.z+at.z-from.z});
      if(d.bend){
        const {slot,replace}=d.bend;
        const bends=[...base.probeBends??[]];
        bends.splice(slot,replace?1:0,replace?shift(bends[slot]):at);
        d.result=editProbe(layout,d.probe,{probeBends:bends});
      }else{
        d.result=editProbe(layout,d.probe,{probeOffset:shift(base.probeOffset??{x:0,z:0})});
      }
      engine.previewProbe(d.result??layout,d.probe);
      tell(d.result?d.bend?'Release to set cable bend':'Release to place probe':'Choose a clear spot on the mat');
      return;
    }
    if(d && 'dial' in d) {
      if(!d.moved&&kindOf(d.dial)==='stepStick')return;
      const value=d.screw?turnScrew(d.screw,engine.ground(e.nativeEvent,d.screw.center.y))
        :d.initial+(e.clientX-d.x+d.y-e.clientY)/2;
      const percent=Math.min(100,Math.max(0,Math.round(value*10)/10));
      if(percent!==(layout.parts[d.dial].wiper??(kindOf(d.dial)==='stepStick'?16:50))) {
        adjustDial(d.dial,percent,!d.changed);
        d.changed=true;
        tell(kindOf(d.dial)==='stepStick'?'Trim '+percent+'%':'Wiper '+percent+'%');
      }
      return;
    }
    if(d && 'slot' in d) {
      if(Math.hypot(d.x-e.clientX,d.y-e.clientY)<4) {
        d.result=undefined;
        engine.update(layout);
        return;
      }
      const point=engine.ground(e.nativeEvent,d.height);
      const wires=[...layout.wires];
      const wire=wires[d.index];
      const bends=[...wire.bends??[]];
      bends.splice(d.slot,d.replace?1:0,matPoint(matSize,point));
      wires[d.index]={...wire,bends};
      d.result={...layout,wires};
      engine.update(d.result);
      tell('Release to set bend');
      return;
    }
    if(adding && !d) {aimItem(adding,e);return;}
    if(d && 'part' in d) {
      if(!d.moved)return;
      const p=engine.ground(e.nativeEvent);
      const old=layout.parts[d.part];
      const {dx,dz}=dragDelta(layout,chosen.length>1?chosen:[d.part],p.x-d.origin.x,p.z-d.origin.z);
      highlight('');
      const moving={x:old.x+dx,z:old.z+dz};
      const top=engine.ground(e.nativeEvent,deckTop);
      const onDeck=deckAt(layout,top);
      const reader=kindOf(d.part)==='microSd'&&engine.uprightReaderAt(e.nativeEvent);
      const anchor=kindOf(d.part)==='sdModule'&&old.holes?moving:undefined;
      d.blocked=undefined;
      if(!moveAsGroup(d.part)&&isMountable(kindOf(d.part))&&hasWiredLeads(layout,d.part)&&
        boardAt(layout,anchor??contactPlane(e,8))){
        d.result=undefined;
        d.blocked='Disconnect the lead wires before mounting this part';
        setPlacement('blocked');guideTo([]);engine.update(layout);tell(d.blocked);return;
      }
      const joined=e.altKey?undefined:snapBreadboard(layout,d.part,moving,chosen);
      d.joining=!!joined;
      const next=joined??(moveAsGroup(d.part)?transformSelection(layout,chosen,dx,dz):
        previewMount(d.part,e,anchor) ?? stackUnder(d.part,e,engine.pickPart(e.nativeEvent,d.part)) ?? placeNear(layout,d.part,reader?layout.parts[reader]:!old.deck&&!isChassis(d.part)&&onDeck?top:moving));
      d.blocked=next?plugConflict(next,layout)
        :moveAsGroup(d.part)&&old.deck?'Move the whole group onto the chassis or clear of its edge.'
        :isMountable(kindOf(d.part))&&boardAt(layout,anchor??contactPlane(e,8))?'No matching free holes. Try another row.'
        :undefined;
      d.result=d.blocked?undefined:next;
      setPlacement(d.result?'ready':'blocked');
      engine.update(d.result ?? layout);
      if(d.blocked){tell(d.blocked);return;}
      if(joined){tell('Release to join breadboards · Alt to place separately');return;}
      if(next&&old.deck&&!next.parts[d.part].deck){tell('Release to detach from the chassis');return;}
      tell(next?.parts[d.part].support?'Stack on '+partName(kindOf(next.parts[d.part].support!)):next ? holeSummary(next.parts[d.part].holes) ?? 'Move '+d.part : 'Space occupied');
      return;
    }
    const start=d?.start || pending;
    if(!start) {highlight(engine.nearest(e.nativeEvent));return;}
    if(d && Math.hypot(d.x-e.clientX,d.y-e.clientY)<4) return;
    const index=d?.index ?? -1;
    const id=engine.snapSocket(e.nativeEvent,layout,start,index);
    highlight(id);
    if(index>=0) engine.mark(layout.wires.length-1);
    const free=id && id!==start && (occupied(id)<0 || occupied(id)===index);
    const point=free?engine.position(id):engine.ground(e.nativeEvent,22);
    engine.update({...layout,wires:layout.wires.filter((_,i)=>i!==index)},
      {wire:{a:start,b:'',color:layout.wires[index]?.color ?? color,flat:layout.wires[index]?.flat,solid:index>=0?layout.wires[index].solid:solid},point});
    const length=Math.round(engine.position(start).distanceTo(point));
    tell(id && !free && id!==start?'Socket occupied':start+' → '+(free?id:'choose a socket')+' · '+length+' mm span');
  }
  function up(e:React.PointerEvent<HTMLDivElement>) {
    setPlacement('');
    const button=held.get(e.pointerId);
    if(!testing && button && kindOf(button)==='button')onPanel('part');
    releaseButton(e.pointerId);
    const d=drag.current;
    if(!d || d.id!==e.pointerId) return;
    drag.current=null;
    scene.current!.controls.enabled=true;
    const moved=d.moved||Math.hypot(d.x-e.clientX,d.y-e.clientY)>=4;
    if('probe' in d){
      if(canvas.current)canvas.current.style.cursor='';
      if(!moved||!d.result||!apply(d.result))scene.current?.previewProbe(layout,d.probe);
      select(d.probe);
      if(!moved)onPanel('part');
      tell(moved&&!d.result?'Choose a clear spot on the mat':'');
      return;
    }
    if('dial' in d) {
      if(!moved&&!d.changed)onPanel('part');
      if(canvas.current)canvas.current.style.cursor='';
      tell(kindOf(d.dial)==='stepStick'?'Turn the rim or drag the center up/down':'Drag knob to adjust · Drag case to move');
      return;
    }
    if('part' in d) {
      guideTo([]);
      if(d.result && moved) apply(d.result);
      else scene.current?.update(layout);
      selectOne(d.part);setChosen(d.joining&&d.result&&moved?[...selectionSet(d.result,chosen)]:chosen);
      if(!moved)onPanel('part');
      tell(!d.result && moved?d.blocked??'Space occupied':d.joining&&moved?joinedHint:'');
      return;
    }
    if('slot' in d) {
      if(d.result) apply(d.result);
      else scene.current!.update(layout);
      select(d.index);
      tell('');
      return;
    }
    const end=scene.current!.snapSocket(e.nativeEvent,layout,d.start,d.index);
    scene.current!.update(layout);
    scene.current!.mark(selection);
    if(Math.hypot(d.x-e.clientX,d.y-e.clientY)<4) {
      if(d.index<0) clickSocket(d.start);
      else tell('Drag either plug to rewire.');
    } else if(end) connect(d.start,end,d.index);
    else {cancel();tell('Drop on a socket to connect.');}
  }
  function startAdding(item:Item) {
    cancel();
    add(item);
    tell(item==='wire'?'Choose a free socket':isBreadboard(item)?'Place beside a matching breadboard to join':'Click to add a new part');
  }
  function cameraLocked(key:string){
    return kindOf(key)==='espCam'&&(!!layout.parts[key]?.upright||Object.values(layout.parts).some(p=>p.host===key||p.reader===key));
  }
  function flipBoard(key:string) {
    if(cameraLocked(key)){
      tell('Detach the camera accessories before flipping the board');return;
    }
    const p=layout.parts[key];
    apply({...layout,parts:{...layout.parts,[key]:{...p,flipped:!p.flipped}}});
    select(key);
  }
  function empty() {
    const next=structuredClone(initial);
    next.matSize=layout.matSize;
    next.flat=layout.flat;
    next.wires=[];
    for(const key of parts) next.parts[key]={x:0,z:0,hidden:true};
    apply(next);
    fitView();
  }
  const info=focus?kindOf(focus):undefined;
  const catalogPart=info?catalogItem(info,selectedProperties?.diode):undefined;
  const carrier=!!selectedPart&&Object.values(layout.parts).some(p=>p.deck===selectedPart||p.reader===selectedPart);
  const deleteHint=clipped?'Delete this breadboard and mounted parts':carrier?(isChassis(selectedPart)?'Remove chassis and keep its parts':'Remove reader and keep microSD'):'Delete selection';
  const armJoint=layout.arm&&jointNames[armKeys.indexOf(focus)];
  const plugWarning=useMemo(()=>plugConflict(layout),[layout]);
  const wiring=adding==='wire'||!!pending;
  const showLibrary=library&&!showInspector;
  const count=Object.values(layout.parts).filter(p=>!p.hidden).length;
  const connected=(id:string)=>byId.get(id)?.part===focus||!!selectedProperties?.holes?.includes(id);
  return <div className="bench" data-panel={showLibrary?'library':showInspector?'inspector':'full'}>
    {showLibrary&&<ComponentLibrary catalog={catalog} disabled={!!status} close={()=>onPanel('')} adding={adding}
      cancel={cancel} startAdding={startAdding} bounds={()=>canvas.current!.getBoundingClientRect()}
      drag={(item,e)=>{
        if(item==='wire'&&solid)return;
        setGhost({x:e.clientX,z:e.clientY});
        const r=canvas.current!.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){
          if(placement==='join')scene.current?.update(layout);
          setPlacement('');guideTo([]);highlight('');tell('Move onto the mat');return;
        }
        aimItem(item,e);
      }}
      clearGhost={()=>{if(placement==='join')scene.current?.update(layout);setGhost(undefined);setPlacement('')}} drop={(item,e)=>{if(item!=='wire'||!solid)drop(item,e)}}/>}
    {boardsToSolder.includes(solderBoard)&&<SolderEditor start={solderBoard} layout={layout} boards={boardsToSolder}
      close={()=>setSolderBoard('')} apply={apply} saveProject={saveProject}/>}
    {ghost && adding && placement!=='join' && !guide.length && !hover && <img className="model-ghost" data-place={placement} alt="" style={{left:ghost.x,top:ghost.z}} src={thumbnail(adding)}/>}
    <div className="bench-main" data-pan={pan}>
      <div className="circuit-tools">
        {!showLibrary&&<button className="open-parts" title="Components (Ctrl+K)" aria-label="Show components" onClick={()=>{cancel();onPanel('library')}}><PanelLeftOpen/><span>Components</span></button>}
        <div className="edit-tools" role="toolbar" aria-label="Edit circuit">
          <button aria-label={toolsLabel} title={toolsLabel} aria-expanded={toolsOpen}
            onClick={()=>{setMenu('');setToolsOpen(!toolsOpen)}}><GripVertical/></button>
          {toolsOpen&&<>
          <button aria-label="Select" title="Select · Esc" aria-pressed={!pan&&!wiring&&!adding} onClick={cancel}><MousePointer2/></button>
          <button aria-label="Pan" title="Pan view" aria-pressed={pan} onClick={()=>{cancel();setPan(!pan)}}><Hand/></button>
          <button aria-label="Wire" title="Connect sockets" aria-pressed={wiring} onClick={()=>wiring?cancel():startAdding('wire')}><Spline/><span>Wire</span></button>
          {!!boardsToSolder.length&&<button title="Solder perfboard" aria-label="Solder" onClick={()=>{
            cancel();setSolderBoard(boardsToSolder.includes(selectedPart)?selectedPart:boardsToSolder[0]);
          }}><CircuitBoard/><span>Solder</span></button>}
          <span className="hud-sep"/>
          <button title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!history.length} onClick={()=>apply(history[history.length-1],true)}><Undo2/></button>
          <button title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2/></button>
          <div className="tool-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu('')}}>
            <button title="More circuit tools" aria-label="More circuit tools" aria-expanded={menu==='more'} onClick={()=>setMenu(menu==='more'?'':'more')}><Ellipsis/></button>
            {menu==='more'&&<div className="studio-pop" onClick={()=>setMenu('')}>
              <button onClick={()=>onPanel('all')}>Circuit inspector</button>
              {(['Multimeter','Oscilloscope'] as const).map(t=><button key={t} onClick={()=>{cancel();chooseInstrument(t)}}>{t}</button>)}
              {Object.keys(layout.parts).some(k=>isChassis(k)&&!layout.parts[k].hidden)&&<button onClick={()=>scene.current?.resetMotion()}>Reset position</button>}
        <button disabled={!layout.wires.length} onClick={()=>apply({...layout,wires:[]})}><Trash2/>Clear wires</button>
        <button disabled={!layout.wires.length} onClick={()=>apply(setWireHeight(layout,true))}
          title="Route flat wires around parts and keep existing manual bends">Route wires</button>

              <button onClick={empty}>Clear workspace</button>
            </div>}
          </div>
          </>}
        </div>
        {!!result.esp.length&&!running&&<button className="power-tool" onClick={power}>DC power</button>}
      </div>
      {instrument&&<Instruments starting={starting} running={running} workerFor={workerFor} tool={instrument} switchTo={chooseInstrument} close={()=>chooseInstrument()}
        sockets={probeSockets} leads={leads} change={setLeads} picking={picking} pick={k=>{cancel();pick(k)}} result={result}/>}
      {wiring&&<div className="wire-tools">
        <div className="wire-height" role="group" aria-label="Jumper type">
          <span>Type</span>
          <div className="wire-height-track">
            <button aria-pressed={!solid} title="Flexible jumper with DuPont plugs" onClick={()=>setSolid(false)}>DuPont</button>
            <button aria-pressed={solid} title="Bendable solid-core wire with stripped ends" onClick={()=>setSolid(true)}>Solid core</button>
          </div>
        </div>
        <WireColors color={color} change={setColor}/>
          <div className="wire-height" role="group" aria-label="All jumper wires">
            <span>All wires</span>
            <div className="wire-height-track">
              {[true,false].map(flat=><button key={String(flat)}
                aria-pressed={(layout.flat??solid)===flat && layout.wires.every(w=>(w.flat??layout.flat??!!w.solid)===flat)}
                title={flat?'Route all jumpers along the surface':'Raise all jumpers above the circuit'}
                onClick={()=>{apply(setWireHeight(layout,flat));if(pending)setPending(pending);else add('wire')}}>{flat?'Flat':'Raised'}</button>)}
            </div>
          </div>

      </div>}
      <div className="bench-view" onPointerDownCapture={down} onPointerMove={move} onPointerUp={up}
        onContextMenu={e=>{
          e.preventDefault();
          const start=rightDown.current;
          rightDown.current=null;
          if(!start||drag.current||status||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)return;
          const key=scene.current?.pickPart(e.nativeEvent);
          if(!key||!layout.parts[key])return;
          const r=e.currentTarget.getBoundingClientRect();
          cancel();select(key);
          setContext({left:Math.max(4,Math.min(r.width-224,e.clientX-r.left)),top:Math.max(4,Math.min(r.height-275,e.clientY-r.top))});
        }}
        onPointerCancel={e=>{if(held.has(e.pointerId))releaseButton(e.pointerId);else if(drag.current?.id===e.pointerId)cancel()}}
        onLostPointerCapture={e=>{releaseButton(e.pointerId);if(drag.current?.id===e.pointerId)cancel()}}
        onPointerLeave={()=>{highlight('');guideTo([]);if(!drag.current)setPlacement('');if((pending||placement==='join')&&!drag.current)scene.current?.update(layout)}}>
        <canvas tabIndex={-1} ref={canvas} aria-label="3D circuit" />
        {visibleSockets.map(({id})=><button hidden={!!status || (!marks.has(id)&&!picking&&!guide.includes(id) && !linked?.has(net(id)) && !available(layout,byId.get(id)!))} data-linked={!!linked?.has(net(id))} disabled={!available(layout,byId.get(id)!)} data-guide={guide.includes(id)} key={id} data-socket={id} data-hover={hover===id}
          data-probe={marks.has(id)?id===leads.com?'com':id===leads.a?'a':'b':undefined}
          data-caption={hover===id && stripNames.has(net(id))?id+' · '+stripNames.get(net(id)):id}
          aria-label={id} onClick={()=>clickSocket(id)} onFocus={()=>highlight(id)} onBlur={()=>highlight('')}/>)}
        {bursts.map(key=><i key={key} data-burst={key} className="led-burst" aria-hidden="true"/>)}
        {status && <span className="bench-status">{status}</span>}
      </div>

      {context&&selectedPart&&<div className="studio-pop part-context" role="group" aria-label="Component actions" style={context}
        onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setContext(undefined)}}
        onKeyDown={e=>{if(e.key==='Escape'){setContext(undefined);canvas.current?.focus()}}}
        onClick={()=>setContext(undefined)}>
        <button autoFocus onClick={()=>onPanel('part')}>Inspect component</button>
        {breadboard&&!selectedProperties?.support&&<button onClick={extend}>Extend breadboard</button>}
        {clipped&&<button onClick={unclip}>Detach breadboard</button>}
        {boardFor(selectedPart)&&<button onClick={()=>openSketch(selectedPart)}>Open board code</button>}
        <button onClick={()=>rotate()}>Rotate</button>
        <button onClick={duplicate}>Duplicate</button>
        {carrier&&<button onClick={detach}>{isChassis(selectedPart)?'Detach chassis':'Eject microSD'}</button>}
        <button onClick={deleteSelection}>{clipped?'Delete this breadboard':carrier?deleteHint:'Delete'}</button>
        {carrier&&<button onClick={deleteAssembly}>Delete assembly…</button>}
      </div>}
      {!!cameras?.length&&<LiveCamera boards={cameras}/>}
      <div className="view-tools" role="toolbar" aria-label="Camera controls">
        <div className="tool-menu mat-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu('')}}>
          <button title={'Mat size · '+matLabel(matSize)} aria-label="Mat size" aria-expanded={menu==='mat'}
            onClick={()=>setMenu(menu==='mat'?'':'mat')}><Grid2X2/><span>Mat</span><ChevronDown/></button>
          {menu==='mat'&&<div className="studio-pop">
            <strong>Mat size</strong>
            {matOptions.map(size=><button key={size} aria-pressed={size===matSize}
              onClick={()=>chooseMat(size)}>{matLabel(size)}{size===matSize&&<Check/>}</button>)}
          </div>}
        </div>
        <span className="hud-sep"/>
        <div className="tool-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu('')}}>
          <button aria-expanded={menu==='view'} title="Camera views" onClick={()=>setMenu(menu==='view'?'':'view')}><Orbit/>Orbit<ChevronDown/></button>
          {menu==='view'&&<div className="studio-pop" onClick={()=>setMenu('')}>
            <button onClick={()=>fitView(true)}><ArrowUp/>Top</button>
            <button onClick={()=>fitView()}><Box/>Orbit</button>
          </div>}
        </div>
        <span className="hud-sep"/>
        <button title="Zoom out" aria-label="Zoom out" onClick={()=>zoomBy(.8)}><Minus/></button>
        <output>{zoom}%</output>
        <button title="Zoom in" aria-label="Zoom in" onClick={()=>zoomBy(1.25)}><Plus/></button>
        <span className="hud-sep"/>
        <button title="Fit all" aria-label="Fit all" onClick={()=>fitView()}><Maximize/></button>
      </div>
      {(fault || failed.size>0) && <div role="alert" className="dc-alert">{fault || damage}
        {!fault && !powered && <button onClick={()=>setFailed(new Set())}>Replace failed parts</button>}</div>}
      {!fault && !!unusedServoPins.length && <div className="dc-alert servo-signal-alert" role="status">
        {unusedServoPins.join(', ')} · Servo pulses detected. No powered servo receives them.
        {result.displays.some(display=>display.power) && <small>Displays respond to commands from the sketch.</small>}
      </div>}
      <div className="bench-feedback" role="status" data-wire={!!selectedWire} data-place={placement}>
        {[...result.uno,...result.esp].filter(r=>r.issue).map(r=><strong key={r.key}>{r.key} · {r.issue}</strong>)}{plugWarning&&<strong>{plugWarning}</strong>}{blocked&&<strong>{blocked}</strong>}{obstruction&&<strong>Arm blocked by {obstruction}</strong>}{hover && <strong>{hover}</strong>}
        {selectedLED && <strong>{powered?selectedLED.volts.toFixed(2)+' V · '+selectedLED.ma.toFixed(1)+' mA':'Vf '+(ledProfile(selectedProperties.ledColor).knee+ledLimits.dynamicOhms*.02).toFixed(2)+' V at 20 mA'}</strong>}
        {selectedKind==='stepStick'&&powered&&result.steppers.filter(s=>s.key===selectedPart&&s.vdd>0).map(s=>
          <strong key={s.key}>VREF {s.vref.toFixed(2)} V · Limit {s.limit.toFixed(2)} A</strong>)}
        {showSwitches ? <>
          <div className="switch-tests" role="group" aria-label="Hold pushbuttons">
            Hold
            {buttonParts.map(key=>{
              const number=key.slice('button'.length)||'1';
              const holes=layout.parts[key].holes;
              return <button key={key} aria-label={'Keep button '+number+' pressed'} aria-pressed={latched.has(key)}
                data-closed={pressed.has(key)} title={(latched.has(key)?'Release':'Keep pressed')+' · Button '+number+(holes?' · '+holes.join(', '):'')}
                onClick={()=>latchButton(key,!latched.has(key))}>B{number}</button>;
            })}
          </div>
          {probe&&measured&&<span className="gate-reading" title={probe.key.toUpperCase()+' · Pin '+probe.gate.out}>
            {measured.issue || <>{probe.chip.op} · {probe.gate.inputs.map(n=>probe.chip.names[n]+' '+measured.levels[n]).join(' · ')} → <b>{probe.chip.names[probe.gate.out]} {measured.levels[probe.gate.out]}</b>
              {probe.gate.inputs.some(n=>measured.levels[n]==='X')&&' · Undefined input. Check wiring and pull resistors.'}</>}
          </span>}
          {notice&&<span>{notice}</span>}
        </> : chosen.length>1?<span>{chosen.length} components selected · {notice || 'Drag or use arrows · Ctrl+D duplicate'}</span>:selectedPart ? (selectedKind && isCarrier(selectedKind)?headerBoards[selectedKind].name:isChassis(selectedPart)?selectedKind==='chassisTwo'?'2WD chassis':'4WD chassis':selectedKind?deviceLabel(selectedKind,selectedPart).toUpperCase():selectedPart)+(mounted?' + mounted parts':'')+' · '+(notice || 'Arrows to move · Backspace to delete')
          : selectedWire ? <span className="wire-endpoints" title="Drag wire to bend · Backspace to delete">
            {selectedWire.a} → {selectedWire.b}
            {!!spacing?.overlaps&&<strong> · Check clearance with {spacing.overlaps} {spacing.overlaps===1?'wire':'wires'}</strong>}
            {!!spacing?.crossings&&<span> · {spacing.crossings} insulated {spacing.crossings===1?'crossing':'crossings'}</span>}
            {notice && <span> · {notice}</span>}
          </span>
          : notice || (pending?pending+' → choose a socket':layout.arm && running && !dc ?
            armKeys.map((key,i)=>{
              const servo=result.servos.find(s=>s.key===key);
              const target=servoCommands.get(key);
              return <span key={key} title="Servo signal target">{jointNames[i]} {servo?.issue ||
                (servo?.pin===undefined?'Disconnected':channelName(servo.pin,drives)+' · '+
                  (target===undefined?'No pulse':target+'°'))}</span>;
            }) : <span className="circuit-count"><Box/>{count} parts　·　{layout.wires.length} wires</span>)}
        {selectedPart && isChassis(selectedPart) && !Object.entries(layout.parts).some(([k,p])=>p.deck===selectedPart&&['ttMotor','caster','encoderDisc','motorBracket','spacer'].includes(kindOf(k))) &&
          <button className="board-code" title="Fit TT motors, wheels and mounting hardware" onClick={()=>{
            try{apply(fitDrivetrain(layout,selectedPart).layout);tell('Drivetrain mounted');}
            catch(e){tell(e instanceof Error?e.message:'Check space around chassis');}
          }}>Add drivetrain</button>}
        {selectedPart && boardFor(selectedPart) && <button className="board-code" onClick={()=>openSketch(selectedPart)}><CodeXml/>Code</button>}
        {selectedWire && <WireColors editing color={selectedWire.color} change={value=>{
          if(value===selectedWire.color) return;
          const wires=[...layout.wires];
          wires[selected]={...selectedWire,color:value};
          apply({...layout,wires});select(selected);
        }}/>}
        {selectedWire && <select aria-label="Selected jumper type" value={selectedWire.solid?'solid':'dupont'}
          onChange={e=>{
            const solid=e.target.value==='solid';
            apply({...layout,wires:layout.wires.map((w,i)=>i===selected?{...w,solid}:w)});
            select(selected);
          }}>
          <option value="dupont">DuPont</option>
          <option value="solid">Solid core</option>
        </select>}
        {selectedWire && <button className="wire-override" onClick={()=>{
          apply(setWireHeight(layout,!wireFlat,selected));select(selected);
        }}>{wireFlat?'Raise wire':'Lay flat'}</button>}
        {selectedKind==='speaker' && <label>Speaker load <select value={selectedProperties.speakerOhms??8}
          onChange={e=>setPartOptions({speakerOhms:Number(e.target.value) as 4|8|16})}>
          {[4,8,16].map(value=><option key={value} value={value}>{value} Ω</option>)}
        </select></label>}
        {selectedKind==='led' && <LedColorField color={selectedProperties.ledColor??'red'} change={ledColor=>setPartOptions({ledColor})}/>}
        {selectedKind==='resistor' && <ResistorValueField key={selectedPart+'-'+selectedProperties.resistance}
          ohms={selectedProperties.resistance??defaultOhms} change={resistance=>setPartOptions({resistance})}/>}
        {resistorBody&&<label className="component-setting">Power rating
          <select value={resistorBody.watts} onChange={e=>{
            const pkg=resistorPackages.find(p=>p.watts===Number(e.target.value));
            if(!pkg||pkg===resistorBody)return;
            const next=resizeResistor(layout,selectedPart,pkg.watts);
            if(!next){tell('Move this resistor to make room for a larger body.');return;}
            if(apply(next))select(selectedPart,next);
          }}>
            {resistorPackages.map(p=><option key={p.watts} value={p.watts}>{p.label}</option>)}
          </select>
        </label>}
        {selectedKind && isCarrier(selectedKind) && !cameraLocked(selectedPart) && !selectedProperties.holes && <button onClick={()=>flipBoard(selectedPart)}>Flip board</button>}
        {selectedPart && kindOf(selectedPart)==='lcd' && <button onClick={()=>flipBoard(selectedPart)}>Flip LCD</button>}
        {selectedPart && (selectedKind==='led'||selectedKind==='resistor'||selectedKind==='capacitor'||selectedKind==='diode'||isBuzzer(selectedPart)) && layout.parts[selectedPart]?.holes && <button title="Reverse leads in the same holes" onClick={()=>rotate(2)}>180°</button>}
        {(selectedWire || selectedPart) && <button aria-label={deleteHint} title={deleteHint+' (Backspace)'} onClick={deleteSelection}><Trash2/></button>}
        {!!layout.wires[selected]?.bends?.length && <button onClick={()=>{
          const wires=[...layout.wires];
          wires[selected]={...wires[selected],bends:[]};
          apply({...layout,wires});
        }}>Straighten</button>}
        {(pending || selectedWire || selectedPart) && <button aria-label="Cancel" onClick={cancel}><X/></button>}
      </div>
    </div>
    {showInspector && <aside className="bench-list" ref={monitorList} aria-label="Inspector">
      <h2 className="inspector-heading">Inspector<button aria-label="Close inspector" onClick={()=>{cancel();onPanel('')}}><X/></button></h2>
      {info&&<>
        <div className="part-heading"><img src={thumbnail(catalogPart??info)} alt=""/><div><strong>{armJoint?armJoint+' servo':partName(catalogPart??info)}</strong>
          <small>{armJoint?'SG90 · 180°':deviceLabel(info,focus)}</small></div></div>
        <div className="part-actions">
        <button aria-label={halfTurn?"Rotate 180 degrees":"Rotate 90 degrees"} aria-keyshortcuts="R" disabled={!selectedPart}
          title={halfTurn?'Rotate 180° (R)':selectedPart?'Rotate 90° (R) · Shift+R for reverse':'Select a component to rotate'}
          onClick={()=>rotate()}><RotateCw/>Rotate</button>

          <button title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={duplicate}><Copy/></button>
          <button title="Favorite" aria-label="Favorite" aria-pressed={catalog.favorites.includes(catalogPart??info)} onClick={()=>catalog.favorite(catalogPart??info)}><Star/></button>
          <button title={deleteHint} aria-label={carrier?deleteHint:'Delete part'} onClick={deleteSelection}><Trash2/></button>
        </div>
        <div className="part-actions">
        {breadboard&&!selectedProperties?.support&&<button onClick={extend}>Extend breadboard</button>}
        {clipped&&<button onClick={unclip}>Detach</button>}
        {chosen.length>1&&!clipped&&<button onClick={()=>apply(groupSelection(layout,chosen))} title="Group · Ctrl+G">Group</button>}
        {chosen.some(k=>layout.parts[k]?.group)&&<button onClick={()=>apply(groupSelection(layout,chosen,true))}>Ungroup</button>}

        </div>
        {breadboard&&<p>{clipped?'Joined boards move together. Use jumpers to connect their strips or rails.':'Drag a matching board beside this one to join them.'}</p>}
        {isSensor(info)&&<SensorMonitor key={focus} kind={info} point={selectedProperties} powered={powered}
          reading={result.sensorReadings.find(t=>t.key===focus)}
          change={(patch,remember)=>adjustDevice(focus,patch,remember)}/>}
        {isTransistor(info)&&<TransistorMonitor key={focus} kind={info} point={selectedProperties}
          reading={powered?result.transistors.find(t=>t.key===focus):undefined}
          change={(patch,remember)=>adjustDevice(focus,patch,remember)}/>}
        {resistorBody&&<p>{resistorBody.label} · {resistorBody.length} × Ø{resistorBody.diameter} mm<br/>A higher rating allows more heat dissipation at the same resistance.</p>}
        {hasLeads(info)&&!selectedProperties.holes&&<section className="lead-settings">
          <h2>Pin bends</h2>
          <div className="part-actions">
            <button onClick={()=>adjustDevice(focus,{leadBends:leadTypes[info].pins.map(()=>0)})}>Straighten all</button>
            <button onClick={()=>adjustDevice(focus,{leadBends:undefined})}>Bend all 90°</button>
          </div>
          {sockets.filter(s=>s.part===focus).map((s,i)=>{
            const angle=selectedProperties.leadBends?.[i]??90;
            return <label key={s.id}>{s.id}
              <input type="range" aria-label={s.id+' bend'} min="0" max="90" step="1" value={angle}
                onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);sliding.current=false;}}
                onLostPointerCapture={()=>{sliding.current=false;}}
                onChange={e=>{
                  const bends=leadTypes[info].pins.map((_,n)=>selectedProperties.leadBends?.[n]??90);
                  bends[i]=e.currentTarget.valueAsNumber;
                  adjustDevice(focus,{leadBends:bends},!sliding.current);
                  sliding.current=e.currentTarget.matches(':active');
                }}/>
              <span>{angle}°</span>
            </label>;
          })}
          <p>Click a pin tip to wire it. Pins straighten automatically on a board.</p>
        </section>}
        {carrier&&<div className="part-actions"><button onClick={detach}>{isChassis(selectedPart)?'Detach chassis':'Eject microSD'}</button><button onClick={deleteAssembly}>Delete assembly…</button></div>}
        {boardFor(focus)&&<button className="open-sketch" onClick={()=>openSketch(focus)}><CodeXml/>Open board code</button>}
      </>}
      {!focus&&<>
      <details className="physics-panel">
        <summary>Physics</summary>
        {([['losses','Wire & contact resistance'],['variation','Part tolerances & ADC noise'],['bounce','Contact bounce'],['sonar','Detect 3D obstacles']] as const).map(([k,label])=>
          <label key={k}><input type="checkbox" checked={!!env[k]} onChange={e=>environment({[k]:e.target.checked})}/>{label}</label>)}
        <label><input type="checkbox" checked={env.light!==undefined} onChange={e=>environment({light:e.target.checked?100:undefined})}/>Scene lighting for LDRs</label>
        {([['light','Ambient light',100,10000,' lx'],['traction','Tire grip',70,100,'%'],['payload','Box mass',25,500,' g'],['grip','Gripper friction',65,100,'%']] as const).map(([k,label,v,max,unit])=>
          (k==='light'?env.light!==undefined:k==='traction'?Object.keys(layout.parts).some(isChassis):layout.arm)&&
          <label key={k}>{label} · {env[k]??v}{unit}<input type="range" min={k==='payload'?1:0} max={max} value={env[k]??v} onChange={e=>environment({[k]:e.target.valueAsNumber})}/></label>)}
        {powered&&result.protectedBoards.map(b=><p key={b.key}>{b.key} · USB {b.load.toFixed(0)} mA · Regulator {b.temperature.toFixed(1)} °C {b.issue}</p>)}
        {powered&&result.wireLoss.filter(w=>w.index===selected||w.drop>.05).map(w=><p key={w.index}>Wire {w.index+1} · {w.ohms.toFixed(3)} Ω · {(w.drop*1000).toFixed(1)} mV drop · ~{w.temperature.toFixed(1)} °C</p>)}
      </details></>}
      {Object.entries(layout.parts).filter(([id,p])=>kindOf(id)==='microSd'&&!p.hidden&&accepts(id)).map(([id,p])=>
        <section className="lcd-monitor" key={id}>
          <h2>Piflow microSD {id.slice(7)||'1'} <small>4 GB</small></h2>
          <p>{p.reader?'Inserted in '+p.reader:'Drag onto the metal slot to insert.'}</p>
          <p>Web Preview → Files to manage local files.</p>
        </section>)}
      {Object.entries(layout.parts).filter(([k,p])=>kindOf(k)==='encoderDisc'&&!p.hidden&&accepts(k)&&p.deck).map(([key,p])=>{
        const pickup=p.pickup;
        const sensor=pickup&&(result.ports.get(pickup.board)?.digital??result.digital).encoders?.find(s=>s.key===key);
        return <section key={key} className="lcd-monitor">
          <h2>{key} <small>20 slots</small></h2>
          <label>Optical pickup <select value={pickup?pickup.board+':'+pickup.pin:''} onChange={e=>{
            const [board,n]=e.target.value.split(':');
            adjustDevice(key,{pickup:board?{board,pin:Number(n) as 2|3}:undefined});
          }}>
            <option value="">None</option>
            {Object.entries(layout.parts).filter(([id,b])=>!b.hidden&&['uno','nano','mega'].includes(kindOf(id))).flatMap(([id])=>
              [2,3].map(n=><option key={id+n} value={id+':'+n}>{id} · D{n}</option>))}
          </select></label>
          {pickup&&<p>Virtual 5 V / GND harness · {sensor?sensor.hz.toFixed(1)+' Hz':'Check shaft, power and free input pin'}</p>}
        </section>;
      })}
      {result.players.filter(relevant).map(r=><section key={r.key} className="lcd-monitor">
        <h2>DFPlayer Mini <small>9600 baud</small></h2>
        <p>{powered?r.volts.toFixed(2)+' V · '+r.ma.toFixed(1)+' mA':'Power off'}</p>
        <p>{powered&&r.issue?r.issue:!r.card&&!r.usbDrive?'Insert a microSD or mount USB media':!r.speaker?'Connect speaker across SPK1 and SPK2':powered?tracks[r.speaker]||(r.routes.length?'Ready':'Check Uno/Nano UART wiring'):'Card inserted'}</p>
        {powered&&!r.issue&&<p>BUSY · {r.busy?'LOW · Playing':'HIGH · Idle'}</p>}
        {powered&&!r.issue&&(r.busyPins.length?r.busyPins.map(p=>
          <p key={p.board+'-'+p.pin}>{p.board} {p.pin<14?'D'+p.pin:'A'+(p.pin-14)} · {p.output?'Pin conflict · use INPUT':p.level===undefined?'Floating':p.level?'HIGH':'LOW'}</p>
        ):<p>BUSY not connected to an AVR input. For the diagnostic, wire BUSY to D4 and share GND.</p>)}
        <p>DAC L/R · line level</p>
        <button onClick={()=>adjustDevice(r.key,{usbDrive:layout.parts[r.key].usbDrive??crypto.randomUUID(),usbInserted:!r.usbDrive})}>
          {r.usbDrive?'Eject USB drive':'Mount USB drive'}</button>
        {r.usbDrive&&<p>Virtual USB drive · Web Preview → Files</p>}
        <p>Arduino TX → 1 kΩ → RX · TX → Arduino RX</p>
      </section>)}
      {result.readers.filter(relevant).map(r=><section key={r.key} className="lcd-monitor">
        <h2>MicroSD module {r.key.slice(8)||'1'} <small>SPI</small></h2>
        {layout.parts[r.key].holes?.map((hole,i)=><div key={hole}><span>{sdPins[i]}</span><code>{hole}</code></div>)}
        <p>{powered?r.volts.toFixed(2)+' V':'Power off'} · {r.inserted?'Card inserted':'No card'}</p>
        <p>Files in Web Preview · Arduino and ESP32 · Read, write and append</p>
      </section>)}
      {result.esp.filter(r=>r.kind==='espCam'&&relevant(r)).map(r=>{
        const point=layout.parts[r.key];
        return <section className="lcd-monitor" key={r.key+':mount'}>
          <h2>Camera mount <small>{point.upright?'Upright':'Flat'}</small></h2>
          <button disabled={!!point.holes||point.flipped} onClick={()=>adjustDevice(r.key,{upright:!point.upright})}>
            {point.upright?'Lay board flat':'Stand board upright'}
          </button>
          {accessory(layout,r.key,'ovLens')&&<label>Flex angle · {point.tilt??0}°
            <input type="range" aria-label="Flex angle" min="0" max="90" value={point.tilt??0}
              onPointerUp={()=>sliding.current=false} onPointerCancel={()=>sliding.current=false}
              onChange={e=>{adjustDevice(r.key,{tilt:e.target.valueAsNumber},!sliding.current);sliding.current=e.target.matches(':active')}}/>
          </label>}
        </section>;
      })}
      {result.esp.filter(r=>r.kind==='espCam'&&relevant(r)).map(r=>
        <section key={r.key+':slot'} className="lcd-monitor">
          <h2>microSD <small>{Object.values(layout.parts).some(p=>p.reader===r.key)?'Inserted':'Empty'}</small></h2>
          <p>{Object.values(layout.parts).some(p=>p.reader===r.key)?'Web Preview → Files · SD_MMC in 1-bit mode leaves GPIO4 free.':'Drag a microSD onto the silver slot under the lens.'}</p>
        </section>)}
      {result.esp.filter(r=>r.kind==='espCam'&&relevant(r)).map(r=>accessory(layout,r.key,'ovLens')?
        <CameraMonitor controls={cameraControl?.(r.key)} key={r.key} board={r.key} enabled={powered&&r.enabled}/>:
        <section key={r.key} className="lcd-monitor"><h2>Camera socket</h2><p>Drag the OV2640 onto this board.</p></section>)}
      {Object.entries(layout.parts).filter(([id,p])=>!p.hidden&&accepts(id)&&['camMb','ovLens'].includes(kindOf(id))).map(([id,p])=>
        <section key={id} className="lcd-monitor">
          <h2>{kindOf(id)==='camMb'?'ESP32-CAM-MB':'OV2640'} <small>{p.host?'Attached':'Loose'}</small></h2>
          {!p.host?<p>Drag onto the ESP32-CAM to attach.</p>:kindOf(id)==='camMb'&&<div>
            {['Boot','Reset'].map(name=><button key={name} {...switchHandlers(id+':'+name)}>{name==='Boot'?'IO0':'RST'}</button>)}
          </div>}
        </section>)}
      {result.esp.filter(relevant).map(r=><EspMonitor adapter={r.kind!=='espCam'||!!accessory(layout,r.key,'camMb')} locked={cameraLocked(r.key)} key={r.key} reading={r} point={layout.parts[r.key]} powered={powered}
        program={!!drives?.some(b=>b.key===r.key) || esp?.key===r.key || (avr?.key===r.key&&avr.firmware)} change={patch=>adjustDevice(r.key,patch)} flip={()=>flipBoard(r.key)}/>)}
      {result.uno.filter(relevant).map(board=><section className="lcd-monitor" key={board.key}>
        <h2>{board.key.toUpperCase()} <small>Power and GPIO</small></h2>
        <button onClick={()=>adjustDevice(board.key,{usb:layout.parts[board.key].usb===false})}>USB · {layout.parts[board.key].usb===false?'Off':'On'}</button>
        <p>{board.volts.toFixed(2)} V · {board.total.toFixed(1)} mA GPIO</p>
        {board.contacts.filter(c=>c.ma>.05).map(c=><p key={c.pin}>{avrName(board.key,c.pin)} · {c.ma.toFixed(1)} mA{c.overload?' · Overload':''}</p>)}
        {board.issue&&<strong>{board.issue}</strong>}
        <p>External supply requires common GND. Output resistance and current warnings are simulated.</p>
      </section>)}
      {result.devices.filter(relevant).map(r=><PowerMonitor key={r.key} reading={r} powered={powered}
        point={layout.parts[r.key]} change={(patch,remember)=>adjustDevice(r.key,patch,remember)}/>)}
      {result.steppers.filter(relevant).map(s=><section key={s.key} className="lcd-monitor servo-monitor">
        <h2>A4988 <small>Stepper driver</small></h2>
        <strong>{!powered?'Power off':s.issue||'Outputs enabled'}</strong>
        <p>VDD {s.vdd.toFixed(2)} V · VMOT {s.vmot.toFixed(2)} V</p>
        <label>VREF adjustment <output>{layout.parts[s.key].wiper??16}%{powered&&s.vdd>0?' · '+s.vref.toFixed(2)+' V':''}</output>
          <input type="range" min={0} max={100} step={.1} value={layout.parts[s.key].wiper??16}
            aria-label={s.key+' VREF adjustment'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);sliding.current=false;}}
            onLostPointerCapture={()=>sliding.current=false}
            onChange={e=>{adjustDial(s.key,e.target.valueAsNumber,!sliding.current);sliding.current=e.target.matches(':active');}}/>
        </label>
        {powered&&s.vdd>0&&<p>Current limit {s.limit.toFixed(2)} A (R100) · 1/{s.divisor} step</p>}
        <p>Turn the screw by its rim, or drag the center up or down.</p>
        <p>Translator phase {s.phase}/64 · Connect RESET to SLEEP and drive STEP/DIR.</p>
      </section>)}
      {result.trimmers.filter(relevant).map(({key,percent,volts,inputs})=><section key={key} className="lcd-monitor servo-monitor">
        <h2>{key.toUpperCase()} <small>103 · 10 kΩ</small></h2>
        <label>Wiper <output>{percent}%</output>
          <input type="range" min="0" max="100" step="0.1" value={percent} aria-label={key+' wiper'}
            onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);sliding.current=false;}}
            onLostPointerCapture={()=>{sliding.current=false;}}
            onChange={e=>{
              adjustDial(key,e.target.valueAsNumber,!sliding.current);
              sliding.current=e.nativeEvent.type!=='keydown' && e.currentTarget.matches(':active');
            }}/>
        </label>
        <p>1–W {Number((percent/10).toFixed(2))} kΩ · W–3 {Number(((100-percent)/10).toFixed(2))} kΩ</p>
        <strong>{!powered?'Power off':result.fault?'Circuit fault':volts===undefined?'Floating wiper':(inputs.join(', ')||'W')+' · '+volts.toFixed(2)+' V'}</strong>
        <p>Drag knob to adjust · Drag case to move</p>
        <p>{layout.parts[key].holes?.map((id,i)=>['1','W','3'][i]+' = '+id).join(' · ')??'1 (black) · W (yellow) · 3 (red)'}</p>
        <p>{esp?'1 → GND · W → ADC · 3 → 3V3':'1 → GND · W → A0 · 3 → 5V'}</p>
      </section>)}
      {result.servos.some(relevant) && <details className="lcd-monitor servo-monitor" open={!focus}>
        <summary>Servo audio</summary>
        <h2>Servo sound
          <button onClick={servoSound.toggle} aria-label={servoSound.muted?'Unmute servos':'Mute servos'}>{servoSound.muted?'Unmute':'Mute'}</button>
        </h2>
        {servoSound.blocked&&<button onClick={servoSound.enable}>Enable servo audio</button>}
        <label>Volume <output>{Math.round(servoSound.volume*100)}%</output>
          <input aria-label="Servo sound volume" type="range" min="0" max="1" step=".05"
          value={servoSound.volume} onChange={e=>servoSound.setVolume(e.target.valueAsNumber)}/></label>
      </details>}
      {buzzers.some(relevant) && <section className="lcd-monitor">
        <h2>{buzzers.some(b=>b.speaker)?'Audio':'Buzzers'}</h2>
        <button onClick={sound.toggle} aria-pressed={sound.muted}>{sound.muted?'Unmute':sound.blocked?'Enable audio':'Mute'}</button>
        {buzzers.filter(relevant).map(b=><div key={b.key}>
          <p><b>{b.speaker?'Speaker':b.active?'Active':'Passive'} {b.key.match(/\d+$/)?.[0]??'1'}</b> · {b.speaker&&tracks[b.key]?tracks[b.key]:b.hz?b.hz+' Hz':'Silent'}</p>
          {b.rms?<p>{b.volts.toFixed(3)} V RMS · {b.ma.toFixed(1)} mA RMS
            <br/>{(b.watts*1000).toFixed(1)} mW · {b.impedance?b.impedance.toFixed(1)+' Ω effective':'Idle'}</p>:
            <p>{b.volts.toFixed(2)} {b.ac?'Vpp':'V'} · ~{b.ma.toFixed(1)} mA{b.ac?' peak':''}</p>}
          {b.issue && !(b.speaker&&tracks[b.key]) && <p>{b.issue}</p>}
          {b.overload && <p>High pin load · Check drive current</p>}
          {!running && <p>{b.speaker?(layout.parts[b.key]?.speakerOhms??8)+' Ω speaker · Use a suitable amplifier':b.active?'5 V DC · + to supply, − to GND':'1.5 Vpp nominal · Use tone() with a series resistor'}</p>}
        </div>)}
      </section>}
      {buttonParts.filter(accepts).map(key=><section key={key} className="lcd-monitor">
        <h2>{key.toUpperCase()} <small>Momentary switch</small></h2>
        <p>Hold the cap to press. Ctrl+click to keep it down. Drag the case to move.</p>
        <button aria-pressed={pressed.has(key)} {...switchHandlers(key)}>{pressed.has(key)?'Pressed · Closed':'Hold to press'}</button>
        <label><input type="checkbox" checked={latched.has(key)}
          onChange={e=>latchButton(key,e.target.checked)}/> Keep pressed for testing</label>
      </section>)}
      {result.sonars.filter(relevant).map(sensor=><section key={sensor.key} className="lcd-monitor servo-monitor">
        <h2>{sensor.key.toUpperCase()} <small>HC-SR04</small></h2>
        <strong>{sensor.issue || (!powered?'Wired · Power off':'TRIG D'+sensor.trig+' · ECHO D'+sensor.echo)}</strong>
        <p>VCC · TRIG · ECHO · GND</p>
        <label>Target distance <output>{sensor.distance===null?'No target':sensor.distance+' cm'}</output>
          <input type="range" min={sonarRange.min} max={sonarRange.max} value={sensor.distance??50}
            aria-label={sensor.key+' target distance'} disabled={!!env.sonar||sensor.distance===null}
            onChange={e=>setDistances({...distances,[sensor.key]:Number(e.target.value)})}/>
        </label>
        <button disabled={!!env.sonar} onClick={()=>setDistances({...distances,[sensor.key]:sensor.distance===null?50:null})}>
          {sensor.distance===null?'Add target':'Remove target'}
        </button>
      </section>)}
      {rgbParts.filter(accepts).map(key=><section key={key} className="lcd-monitor rgb-monitor">
        <h2>{key.toUpperCase()} <small>Common cathode</small></h2>
        <dl>{rgbReadings.filter(reading=>reading.part===key).map(reading=><div key={reading.key}>
          <dt>{reading.channel}</dt>
          <dd>{failed.has(reading.key)||powered&&reading.state==='Burned out'?'Burned out':
            powered?reading.ma.toFixed(1)+' mA · '+reading.state:'Off'}</dd>
        </div>)}</dl>
        <p>Use a separate series resistor for each colour.</p>
      </section>)}
      {layout.arm&&(!focus||armUpgrade)&&<section className="lcd-monitor">
        <h2>4-DOF Robot Arm</h2>
        <p>Base · Shoulder · Elbow · Gripper</p>
        {armUpgrade&&<>
          <p>All four servos draw power from USB. Stop the simulation to add a separate 5 V supply with common ground.</p>
          <button disabled={powered} onClick={()=>apply(armUpgrade)}>Add servo supply</button>
        </>}
        <p>Drag a Cargo box from Props. The preset starts at 66°, 90°, 114°.</p>
        <p>Try <code>90,90,0,0</code> then close the claw to 90° and raise the elbow. Open to 0° to drop.</p>
        <button onClick={()=>scene.current?.resetBoxes()}>Reset boxes</button>
      </section>}
      {result.servos.filter(relevant).map(s=>{
        const command=servoCommands.get(s.key);
        return <section key={s.key} className="lcd-monitor servo-monitor">
          <h2>{layout.arm&&jointNames[armKeys.indexOf(s.key)]||s.key.toUpperCase()} <small>SG90 · 180°</small></h2>
          <strong>{s.issue || (!powered?'Wired · Power off':command===undefined?'Waiting for pulses on '+channelName(s.pin!,drives):channelName(s.pin!,drives)+' · Target '+command+'°')}</strong>
          <label>Mechanical load <output>{layout.parts[s.key].loadPercent??0}%</output>
            <input type="range" min={0} max={100} value={layout.parts[s.key].loadPercent??0} onPointerDown={()=>sliding.current=false}
              onChange={e=>{adjustDevice(s.key,{loadPercent:e.target.valueAsNumber},!sliding.current);sliding.current=e.target.matches(':active')}}/>
          </label>
          {powered&&<p>{s.ma.toFixed(1)} mA est. · {(result.charges[s.key+':temp']??25).toFixed(1)} °C · Shaft {scene.current?.servoAngle(s.key)??90}°{command!==undefined&&s.stalled?' · Stalled':''}</p>}
          {powered && command===undefined && <p>Shaft angle unavailable</p>}
          <p>{powered?s.volts.toFixed(2):'0.00'} V · Brown GND · Red VCC<br/>Orange SIG → {s.pin===undefined?'Controller pin':channelName(s.pin,drives)}</p>
          {!powered && <label>Preview angle <output>{previewAngles[s.key]??90}°</output>
            <input type="range" min="0" max="180" aria-label={s.key+' preview angle'}
              value={previewAngles[s.key]??90} onChange={e=>previewServo({...previewAngles,[s.key]:Number(e.target.value)})}/>
          </label>}
        </section>;
      })}
      {result.logicICs.filter(relevant).map(r=>{
        const chip=logicChips[r.kind],holes=layout.parts[r.key].holes;
        const showPin=(n:number)=>{
          const hole=holes?.[chip.leads.indexOf(n)];
          const level=n===chip.ground?0:n===chip.supply?1:r.levels[n];
          return <span key={n} title={hole??'Pin '+n}>
            <b>{n}</b> {chip.names[n]}
            <em data-high={powered&&r.enabled&&level===1}>{!powered||!r.enabled||chip.names[n]==='NC'?'–':level}</em>
          </span>;
        };
        return <section key={r.key} className="lcd-monitor">
          <h2>{partNumber(r.kind)} <small>{chip.sequential?chip.description:r.gates.length+' × '+chip.description}</small></h2>
          <strong>{!powered?'Power off':r.issue||r.volts.toFixed(2)+' V · Powered'}</strong>
          <p>Pin {chip.supply} {chip.names[chip.supply]} ({chip.min}–{chip.max} V) · Pin {chip.ground} {chip.names[chip.ground]}</p>
          <div className="logic-pinout" aria-label="Pinout, notch at top">
            {Array.from({length:chip.count/2},(_,i)=>[showPin(i+1),showPin(chip.count-i)])}
          </div>
          {powered&&r.floating.length>0&&<p>X · Check floating or undefined inputs {r.floating.join(', ')}.</p>}
          {r.kind==='cd4017be'&&<p>Hold INH and RST low to count rising CLK edges. Drive RST high to return to Q0.</p>}
          {r.kind==='cd4013be'&&<p>Each rising CLK edge copies D to Q. SET and RST override CLK when high.</p>}
          {chip.schmitt&&<p>Each input retains its last level between the two switching thresholds.</p>}
          {chip.openDrain&&<p>Open-drain outputs. Add a pull-up to VCC (e.g. 4.7 kΩ). Z means undriven.</p>}
          {!holes&&<p>Drop across the breadboard center gap to mount.</p>}
        </section>;
      })}
      {result.displays.filter(relevant).map(d=>{
        const f=frames?.[d.key];
        if(d.key.startsWith('oled')){
          const spi=kindOf(d.key)==='oledSpi';
          return <section key={d.key} className="lcd-monitor">
            <h2>SSD1306 <small>128 × 64 · {spi?'SPI':'I²C'}</small></h2>
            {!spi&&<label>Address <select aria-label={d.key+' I2C address'} value={layout.parts[d.key].lcdAddress??60}
              onChange={e=>adjustDevice(d.key,{lcdAddress:Number(e.target.value)})}>
              <option value={60}>0x3C</option><option value={61}>0x3D</option>
            </select></label>}
            <strong>{d.issue||(!powered?'Power off':!f?.initialized?'Waiting for display commands':f.backlight?'Display on':'Display off')}</strong>
            <p>{powered?d.volts.toFixed(2):'0.00'} V · {powered?d.ma.toFixed(1):'0.0'} mA est.</p>
            <p>{spi?'SCL → SCK · SDA → MOSI. Set RES, DC and CS in the sketch.':'SCL → SCL · SDA → SDA. Use the selected address in the sketch.'}</p>
            <p>Yellow rows 0–15 · Blue rows 16–63</p>
          </section>;
        }
        const carrier=result.esp.find(r=>r.key===(esp?.key??avrKey))??(!avrKey?result.esp[0]:undefined);
        return <section key={d.key} className="lcd-monitor">
          <h2>{d.key.toUpperCase()} 16×2 <small>I²C</small></h2>
          <label>Address <select aria-label={d.key+' I2C address'} value={layout.parts[d.key].lcdAddress??39} onChange={e=>adjustDevice(d.key,{lcdAddress:Number(e.target.value)})}>
            <option value={39}>0x27</option><option value={63}>0x3F</option>
          </select></label>
          <strong>{d.issue || (!powered?'Wired · Power off':dc||test?(result.esp.length&&layout.parts.uno?.hidden?'Select the matching board to run code':'DC only · No data'):f?.initialized?'I²C active':'Waiting for LCD commands')}</strong>
          <p>{powered?d.volts.toFixed(2):'0.00'} V · {powered?d.ma.toFixed(1):'0.0'} mA est.<br/>Backlight {powered&&d.power&&f?.backlight!==false?'on':'off'}</p>
          <button onClick={()=>flipBoard(d.key)}>{layout.parts[d.key].flipped?'Show display':'Show backpack'}</button>
          {carrier && carrier.kind!=='nano' ? <>
            <p>VCC → {carrier.kind==='nodeMcu'||carrier.kind==='wroomU'?'5V':'VIN'} · GND → GND<br/>SDA → GPIO{esp?.sda??21} · SCL → GPIO{esp?.scl??22}</p>
            <p>Simulation assumes 3.3 V I²C levels. Use level shifting with 5 V pull-ups on hardware.</p>
          </> : <p>VCC → 5V · GND → GND<br/>{avrKey?.startsWith('mega')||(!avrKey&&result.uno.some(b=>b.key.startsWith('mega')))?'SDA → D20 · SCL → D21':'SDA → A4 · SCL → A5'}</p>}
          <p>Use LCD I²C in Blocks and run the sketch for your selected board. Restart after reconnecting power.</p>
        </section>;
      })}
      {powered&&result.thermal.filter(t=>kindOf(t.key)!=='resistor'&&(t.key===selectedPart&&!isTransistor(kindOf(t.key))||t.temperature>=85||t.burned)).map(t=>
        <section key={t.key} className="lcd-monitor">
          <h2>{deviceLabel(kindOf(t.key),t.key)} · Thermal</h2>
          <p>{t.temperature.toFixed(1)} °C est. · {t.watts.toFixed(3)} W heat</p>
          {t.temperature>=85&&<strong>{t.burned?'Failed open':'Overheating'}</strong>}
        </section>)}
      {powered&&result.resistors.filter(r=>r.key===selectedPart||r.overloaded||r.temperature>=100).map(r=>
        <section key={r.key} className="lcd-monitor"><h2>{r.key.toUpperCase()} <small>{resistorPackage(r.rating).label}</small></h2>
          <p>{r.watts.toFixed(3)} W ({Math.round(100*r.watts/r.rating)}%) · {r.temperature.toFixed(1)} °C est.</p>
          {failed.has(r.key)?<strong>Failed open</strong>:r.overloaded?<strong>Resistor overload</strong>:r.temperature>=100&&<strong>Running hot</strong>}
        </section>)}
      {lights.some(relevant) && <><h2>LED circuit</h2>
      <p className="rating">Nominal LED profiles · {ledLimits.maxMA} mA max</p>
      {lights.filter(relevant).map(l=><section key={l.key} className="reading" data-state={failed.has(l.key)?'Burned out':powered?l.state:'Off'}>
        <strong>{l.key.toUpperCase()} · {ledProfile(layout.parts[l.key].ledColor).label} · {failed.has(l.key)?'Burned out':powered?l.state:'Off'}</strong>
        <span>{powered?l.volts.toFixed(2):'0.00'} V across LED · {powered?l.ma.toFixed(1):'0.0'} mA</span>
        {powered && l.source && <span>Source {l.source.replace('3V3','3.3 V')}</span>}
        {failed.has(l.key) && <button disabled={powered} onClick={()=>setFailed(new Set([...failed].filter(k=>k!==l.key)))}>Replace LED</button>}
      </section>)}
      {failed.size>0 && <p>Stop power and check the circuit before replacing failed parts.</p>}
      {!focus&&!powered && <p>{result.esp.length?'Select the matching board below to run a sketch. Use DC power for manual GPIO.':'Use DC power for 5V and 3V3 without code.'}</p>}
      </>}
      <h2>{focus?'Connections':'Jumpers'} {!focus&&<small>{layout.wires.length}</small>}</h2>
      {focus&&selectedProperties?.holes&&<p>{holeSummary(selectedProperties.holes)}</p>}
      {focus&&!selectedProperties?.holes&&!layout.wires.some(w=>connected(w.a)||connected(w.b))&&<p>No direct connections</p>}
      {layout.wires.map((wire,i)=>(!focus||connected(wire.a)||connected(wire.b))&&<div key={i}>
        <button aria-pressed={selected===i} onClick={()=>{cancel();select(i)}}><i style={{background:wire.color}}/>{wire.a} → {wire.b}</button>
        <button aria-label={'Remove '+wire.a+' to '+wire.b} onClick={()=>remove(i)}><Trash2/></button>
      </div>)}
      {!focus&&<>
      {!layout.wires.length && <p>Choose a wire color, then drag from a socket to another.</p>}
      {!result.displays.length && !result.servos.length && <><h3>Breadboard</h3>
      <p>A–E and F–J form separate groups of five for each number. Each + or − rail is continuous and independent. Wire it to a supply. Hover to trace.</p></>}
      <h3>Controls</h3>
      <p>Click one socket, then another to connect. The green ring shows where the plug will land.</p>
      <p>Drag a wire to bend it or a plug to reconnect it. Select a wire or part and press Backspace or Delete to remove it.</p>
      <p>Use the arrow keys to move a selected part one hole at a time. Shift+click parts to select several. Ctrl+D duplicates, Ctrl+G groups, Ctrl+Shift+G ungroups. Press R to rotate a part or Shift+R to reverse. Drag empty space to orbit. Right-drag to pan. Scroll to zoom. Esc cancels wiring.</p>
      <p>Save the project to keep this circuit with its code and blocks.</p></>}
    </aside>}
  </div>;
}
