import {selectionSet,transformSelection,duplicateSelection,groupSelection} from './selection.ts';
import {fitDrivetrain} from './car.ts';
import {channelName,channelStride,signals,type BoardDrive} from './boardSignals.ts';
import {armKeys,jointNames} from './robotArm.ts';
import {boardFor} from './sketchTabs.ts';
import {withDrive,type EspDrive} from './espDrive.ts';
import {isCarrier,headerBoards} from './espPins';
import {EspMonitor} from './EspMonitor';
import { useMemo, useEffect, useRef, useState } from 'react';
import { CodeXml, ArrowUp, BookOpen, Box, ChevronDown, Maximize, Minus, Plus, RotateCw, Trash2, Undo2, X } from 'lucide-react';
import { PowerMonitor } from './PowerMonitor';
import { stepSeconds, type Charge } from './powerParts';
import { worldPoint,isChassis,deckAt,deckTop,boundsOf,isHolder,isBuzzer,colors, setWireHeight, nudgePart, rotatePart, place, snapMount, removePart, available, net, byId, parts, initial, powerExample, kindOf, nextId, getSockets, isBoard, isMountable, rgbChannels, type Layout, type Part, type Point } from './bench';
import {sonarRange} from './digital.ts';
import type {LcdFrames} from './lcd.ts';
import { solveDC } from './dc';
import { servoTarget } from './servo.ts';
import { defaultOhms,ledLimits,ledProfile } from './componentValues.ts';
import { LedColorField,ResistorValueField,WireColors } from './PartSettings.tsx';
import { buzzerStates,type Tones } from './buzzer';
import { useBuzzerAudio } from './useBuzzerAudio';
import {useServoAudio} from './useServoAudio';
import { createBench } from './benchScene';
import './bench.css';
import { LibrarySearch } from './Library';

const catalog = [
  ['uno','Arduino Uno',new URL('../PinFlow-3D/arduino-uno-r3-dip.png',import.meta.url).href],
  ['nano',headerBoards.nano.name,new URL('../PinFlow-3D/arduino-nano.png',import.meta.url).href],
  ['espDev',headerBoards.espDev.name,new URL('../PinFlow-3D/esp32-devkit-v1.png',import.meta.url).href],
  ['nodeMcu',headerBoards.nodeMcu.name,new URL('../PinFlow-3D/nodemcu-32s.png',import.meta.url).href],
  ['breadboard','Mini · 170','/breadboard.svg'],
  ['resistor','Resistor',new URL('../PinFlow-3D/resistor-220-ohm.png',import.meta.url).href],
  ['led','LED',new URL('../PinFlow-3D/led-red-5mm.png',import.meta.url).href],
  ['wire','Jumper wire',new URL('../PinFlow-3D/jumper-wires.png',import.meta.url).href],
  ['halfboard','Half · 400','/halfboard.svg'],
  ['fullboard','Full · 830','/fullboard.svg'],
  ['lcd','LCD 16×2 I²C',new URL('../PinFlow-3D/lcd-1602-i2c.png',import.meta.url).href],
  ['servo','SG90 Servo · 180°',new URL('../PinFlow-3D/servo-sg90-180.png',import.meta.url).href],
  ['button','Pushbutton',new URL('../PinFlow-3D/tactile-pushbutton.png',import.meta.url).href],
  ['sonar','HC-SR04 Ultrasonic',new URL('../PinFlow-3D/hc-sr04.png',import.meta.url).href],
  ['trimmer','Potentiometer 10 kΩ',new URL('../PinFlow-3D/trimmer-103.png',import.meta.url).href],
  ['dfPlayer','DFPlayer Mini',new URL('../PinFlow-3D/dfplayer-mini.png',import.meta.url).href],
  ['speaker','Mini speaker',new URL('../PinFlow-3D/mini-speaker.png',import.meta.url).href],
  ['sdModule','MicroSD module',new URL('../PinFlow-3D/microsd-spi.png',import.meta.url).href],
  ['microSd','Piflow microSD',new URL('../PinFlow-3D/piflow-microsd.png',import.meta.url).href],
  ['activeBuzzer','Active buzzer',new URL('../PinFlow-3D/buzzer-active.png',import.meta.url).href],
  ['passiveBuzzer','Passive buzzer',new URL('../PinFlow-3D/buzzer-passive.png',import.meta.url).href],
  ['capacitor','Capacitor',new URL('../PinFlow-3D/capacitor-1uf.png',import.meta.url).href],
  ['diode','Diode',new URL('../PinFlow-3D/diode-1n5822.png',import.meta.url).href],
  ['ldr','LDR GL5528',new URL('../PinFlow-3D/ldr-gl5528.png',import.meta.url).href],
  ['battery','18650 · 1 slot',new URL('../PinFlow-3D/holder-1s.png',import.meta.url).href],
  ['batteryPair','18650 · 2 slots',new URL('../PinFlow-3D/holder-2s.png',import.meta.url).href],
  ['batteryTriple','18650 · 3 slots',new URL('../PinFlow-3D/holder-3s.png',import.meta.url).href],
  ['batteryQuad','18650 · 4 slots',new URL('../PinFlow-3D/holder-4s.png',import.meta.url).href],
  ['buck','Buck LM2596',new URL('../PinFlow-3D/buck-lm2596.png',import.meta.url).href],
  ['ttMotor','TT motor',new URL('../PinFlow-3D/tt-motor.png',import.meta.url).href],
  ['wheel','Wheel · 65 mm',new URL('../PinFlow-3D/tt-wheel.png',import.meta.url).href],
  ['driver','L9110S driver',new URL('../PinFlow-3D/l9110s.png',import.meta.url).href],
  ['chassisTwo','Chassis · 2WD',new URL('../PinFlow-3D/chassis-two.png',import.meta.url).href],
  ['chassisFour','Chassis · 4WD',new URL('../PinFlow-3D/chassis-four.png',import.meta.url).href],
  ['caster','Swivel caster',new URL('../PinFlow-3D/swivel-caster.png',import.meta.url).href],
  ['encoderDisc','Encoder disc',new URL('../PinFlow-3D/encoder-disc.png',import.meta.url).href],
  ['motorBracket','TT bracket',new URL('../PinFlow-3D/tt-bracket.png',import.meta.url).href],
  ['spacer','Brass standoff',new URL('../PinFlow-3D/brass-spacer.png',import.meta.url).href],
  ['relay','Relay 5 / 12 V',new URL('../PinFlow-3D/relay-srd.png',import.meta.url).href],
  ['rgb','RGB LED',new URL('../PinFlow-3D/rgb-led-5mm.png',import.meta.url).href],
] as const;
type Item = Part | 'wire';

type Drag = {x:number;y:number;id:number} & (
  {dial:string; initial:number; changed?:boolean} |
  {part:string; origin:Point; result?:Layout} | {start:string;index:number} |
  {index:number; height:number; slot:number; replace:boolean; result?:Layout}
);

export default function Bench({tracks,muteTracks,openSketch,feedback,layout,setLayout,avrKey,pullups,tx,rx,esp,buttons,tones,pwm,drives,servoPulseUs,frames,loadExample,outputs,driven,running,dc,power,reportDigital,reportIssue,library,inspector}:{
  tracks:Record<string,string>;muteTracks:(muted:boolean)=>void;
  openSketch:(key:string)=>void;
  feedback:{current:import('./espFirmware.ts').BenchFeedback|undefined};
  layout:Layout;avrKey?:string;tx?:boolean;rx?:boolean;pullups?:number;esp?:EspDrive;buttons:{current:ReadonlySet<string>};setLayout:(next:Layout)=>void;
  tones?:Tones;
  pwm?:Record<number,number>;drives?:BoardDrive[];
  servoPulseUs?:Record<number,number>;frames?:LcdFrames;loadExample:(example:'carTwo'|'carFour'|'arm'|'lcd'|'espDev'|'nodeMcu'|'espLcd'|'nodeLcd'|'nano'|'nanoLcd')=>boolean;
  outputs:number;running:boolean;library:boolean;inspector:boolean;driven:number;dc:boolean;power:()=>void;reportDigital:(used:boolean)=>void;reportIssue:(message:string)=>void;
}) {
  const [query,search]=useState('');
  const [adding,add]=useState<Item>();
  const [ghost,setGhost]=useState<Point>();
  const keywords:Partial<Record<Item,string>>={
    nano:'arduino nano atmega328p classic mini usb',
    espDev:'esp-32 doit esp32 devkit v1 30 pin',nodeMcu:'node mcu esp32 wroom esp32s 38 pin',
    diode:'schottky rectifier 1n5820 1n5821 1n5817 1n5818 1n5819 1n4001 1n4004 1n4007 silicon',capacitor:'electrolytic 160v polarized 1uf',ldr:'photoresistor light sensor',
    dfPlayer:'amplifier mp3 decoder sd card audio DFR0299',speaker:'audio sound 8 ohm',microSd:'sd card 4 gb files storage mp3',sdModule:'sd card reader spi adapter',
    chassisTwo:'robot car clear acrylic 2 wheel',chassisFour:'robot car clear acrylic 4 wheel',caster:'ball wheel roller robot car',encoderDisc:'black wheel speed robot car',spacer:'rod hex pillar robot car',motorBracket:'motor mount holder robot car',
    ttMotor:'dc gearbox gearmotor robot',driver:'h bridge dual dc motor',wheel:'tt tyre tire',buck:'step down voltage regulator dc dc converter',relay:'songle switch srd spdt hong wei jqc3f 12v'
  };
  const matches=catalog.filter(([item,name])=>(name+' '+(item.startsWith('battery')?'battery holder li-ion':keywords[item]??'')+(item==='trimmer'?' trimmer 10 kΩ trimpot pot 10k 10 k ohm 103 variable resistor':'')+(item==='servo'?' motor micro 9g 180 deg':'')+(item==='lcd'?' i2c 1602 16x2 display':'')+(item.includes('board')?' breadboard':'')+(item==='halfboard'||item==='fullboard'?' power rails':'')+(item==='fullboard'?' long':'')).toLowerCase().includes(query.trim().toLowerCase()));
  const canvas=useRef<HTMLCanvasElement>(null);
  const scene=useRef<ReturnType<typeof createBench> | null>(null);
  const [blocked,setBlocked]=useState(false);
  useEffect(()=>{
    const timer=setInterval(()=>setBlocked(scene.current?.motionState().collision??false),250);
    return ()=>clearInterval(timer);
  },[]);
  const [history,setHistory]=useState<Layout[]>([]);
  const [color,setColor]=useState(colors.Red);
  const [pending,setPending]=useState('');
  const [selection,selectOne]=useState<number|string>(-1);
  const [chosen,setChosen]=useState<string[]>([]);
  function select(value:number|string){
    selectOne(value);
    setChosen(typeof value==='string'?[...selectionSet(layout,[value])]:[]);
  }
  const selected=typeof selection==='number'?selection:-1;
  const selectedPart=typeof selection==='string'?selection:'';
  const selectedWire=layout.wires[selected];
  const monitorList=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!selectedPart) return;
    const list=monitorList.current;
    const section=list?.querySelector<HTMLElement>('[data-device="'+selectedPart+'"]');
    if(list && section && !section.contains(document.activeElement)) {
      const box=section.getBoundingClientRect(),view=list.getBoundingClientRect();
      if(box.top<view.top || box.bottom>view.bottom) list.scrollTop+=box.top-view.top;
    }
  },[selectedPart,inspector]);
  const wireFlat=selectedWire?.flat??layout.flat??false;
  const selectedProperties=layout.parts[selectedPart];
  const selectedKind=selectedPart?kindOf(selectedPart):undefined;
  const mounted=selectedPart && Object.values(layout.parts).some(p=>p.holes && byId.get(p.holes[0])?.part===selectedPart);
  const [notice,tell]=useState('');
  const [guide,guideTo]=useState<string[]>([]);
  const [hover,highlight]=useState('');
  const [hudOpen,setHudOpen]=useState(false);
  const [status,setStatus]=useState('Loading models…');
  const [test,setTest]=useState(false);
  const [pressed,setPressed]=useState<ReadonlySet<string>>(new Set());
  const [distances,setDistances]=useState<Record<string,number|null>>({});
  function press(key:string,down:boolean) {
    setPressed(previous=>{
      if(previous.has(key)===down) return previous;
      const next=new Set(previous);
      if(down) next.add(key); else next.delete(key);
      return next;
    });
  }
  const [previewAngles,previewServo]=useState<Record<string,number>>({});
  const drag=useRef<Drag|null>(null);
  const heldButton=useRef<{key:string;pointer:number}|null>(null);
  function releaseButton(pointer?:number) {
    const held=heldButton.current;
    if(!held || (pointer!==undefined && pointer!==held.pointer)) return;
    heldButton.current=null;
    press(held.key,false);
    tell('');
  }
  useEffect(()=>{
    const release=()=>{releaseButton();setPressed(new Set());};
    window.addEventListener('blur',release);
    return ()=>window.removeEventListener('blur',release);
  },[]);
  const sockets=useMemo(()=>getSockets(layout),[layout]);
  const visibleSockets=useMemo(()=>sockets.filter(s=>!isBoard(s.part) ||
    s.id===hover || s.id===pending || guide.includes(s.id)),[sockets,hover,pending,guide]);
  useEffect(()=>{scene.current?.redraw()},[visibleSockets]);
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
    reportDigital(Object.keys(layout.parts).some(k=>['nano','lcd','servo','sonar','button','trimmer'].includes(kindOf(k))&&!layout.parts[k].hidden) || layout.wires.some(w=>[w.a,w.b].some(id=>/^(U\d+ )?(?:D\d+|A[0-5])$/.test(id))));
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
  // Mounted boards expose their GPIO names at the free holes of each strip.
  const stripNames=useMemo(()=>{
    const names=new Map<string,string>();
    for(const r of result.esp) for(const pin of r.contacts) if(pin.hole) names.set(net(pin.hole),pin.id);
    return names;
  },[result.esp]);
  useEffect(()=>{
    feedback.current={distances,charge,failed};
    return ()=>{feedback.current=undefined;};
  },[distances,charge,failed,feedback]);
  const nextCharge=useRef<Charge>({});
  const dynamic=Object.keys(result.charges).length>0||result.servos.length>0||result.devices.some(r=>r.kind==='relay');
  const motion=useRef(new Map<string,number>());

  useEffect(()=>{
    if(!powered || !dynamic) {
      setCharge(old=>Object.keys(old).length?{}:old);
      return;
    }
    const timer=setInterval(()=>setCharge(old=>{
      const next={...nextCharge.current};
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
        :{...b,outputs:high?b.outputs|(1<<n):b.outputs&~(1<<n)});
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
  useEffect(()=>scene.current?.espLamps(result.esp,powered,avrKey,tx,rx,drives),[result.esp,powered,avrKey,tx,rx,status]);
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
      scene.current.controls.addEventListener('change',()=>highlight(''));
    }
    catch { fail(); }
    return ()=>scene.current?.dispose();
  },[]);
  useEffect(()=>{ scene.current?.illuminate(!!boardLit,lit,failed,drives&&!fault?new Set(drives.filter(d=>d.outputs&8192).map(d=>d.key)):undefined); },[boardLit,lit,failed,status,layout,drives,fault]);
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
  useEffect(()=>scene.current?.powerDevices(result.devices,powered),[result.devices,powered,status]);
  useEffect(()=>scene.current?.pressButtons(pressed),[pressed,status,layout]);
  useEffect(()=>scene.current?.display(result.bus,frames??{},powered),[result.bus,frames,powered,status]);
  useEffect(()=>{scene.current?.mark(chosen.length>1?chosen:selection)},[selection,chosen,status]);
  useEffect(()=>{if(running)setTest(false)},[running]);

  function cancel() {
    releaseButton();
    add(undefined);
    setGhost(undefined);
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
  function apply(next:Layout,undo=false) {
    cancel();
    setHistory(old=>undo?old.slice(0,-1):[...old.slice(-39),layout]);
    const present=(key:string)=>next.parts[key]&&!next.parts[key].hidden;
    if([...failed].some(id=>!present(id.split(':')[0])))
      setFailed(new Set([...failed].filter(id=>present(id.split(':')[0]))));
    if([...pressed].some(key=>!present(key))) setPressed(new Set([...pressed].filter(present)));
    if(Object.keys(previewAngles).some(key=>!next.parts[key]||next.parts[key].hidden))
      previewServo(Object.fromEntries(Object.entries(previewAngles).filter(([key])=>next.parts[key]&&!next.parts[key].hidden)));
    setLayout(next);
    scene.current?.update(next);
  }
  const sliding=useRef(false);
  function adjustDevice(key:string,patch:Partial<Point>,remember=true) {
    if(remember) setHistory(old=>[...old.slice(-39),layout]);
    const next={...layout,parts:{...layout.parts,[key]:{...layout.parts[key],...patch}}};
    setLayout(next);
    if(patch.lux===undefined && patch.setpoint===undefined) scene.current?.update(next);
    select(key);
  }
  function adjustDial(key:string,wiper:number,remember:boolean) {
    if(remember) setHistory(old=>[...old.slice(-39),layout]);
    const next={...layout,parts:{...layout.parts,[key]:{...layout.parts[key],wiper}}};
    setLayout(next);
    scene.current?.adjustDial(next,key);
    select(key);
  }
  function setPartOptions(options:Pick<Point,'ledColor'|'resistance'>) {
    if(!selectedPart||!selectedProperties) return;
    apply({...layout,parts:{...layout.parts,[selectedPart]:{...selectedProperties,...options}}});
    select(selectedPart);
  }

  function remove(index:number) {
    if(index>=0) apply({...layout,wires:layout.wires.filter((_,i)=>i!==index)});
  }
  function rotate(step=1) {
    if(!selectedPart || drag.current) return;
    const next=chosen.length>1?transformSelection(layout,chosen,0,0,step):rotatePart(layout,selectedPart,step);
    if(!next) {tell('No room to rotate · Move to a clear area');return;}
    apply(next);
    selectOne(selectedPart);
    const {turn,holes}=next.parts[selectedPart];
    const pins=holes ? ' · '+holeSummary(holes) : '';
    tell((turn??0)*90+'°'+pins+(holes && net(holes[0])===net(holes[1])?' · Same strip':''));
  }
  function deleteSelection() {
    if(selectedWire) remove(selected);
    else if(selectedPart){
      let next=layout;for(const k of selectionSet(layout,chosen.length?chosen:[selectedPart]))next=removePart(next,k);
      apply(next);select(-1);
    }
  }
  function duplicate(){
    const result=duplicateSelection(layout,chosen);
    if(!result){tell('No clear space to duplicate');return;}
    apply(result.layout);setChosen(result.keys);selectOne(result.keys.at(-1)??-1);
    tell('Duplicated components and internal wires');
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
      : {a:start,b:end,color};
    apply({...layout,wires});
    select(index<0?wires.length-1:index);
    tell(start+' → '+end);
  }
  function clickSocket(id:string) {
    if(pending) connect(pending,id,-1);
    else if(occupied(id)>=0) {select(occupied(id));tell('Drag either plug to rewire.');}
    else {select(-1);setPending(id);tell('');}
  }

  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.target instanceof HTMLElement && event.target.closest('dialog[open]')) return;
      if(event.key==='Escape') cancel();
      if(event.defaultPrevented || event.isComposing ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="textbox"]')))) return;
      if((event.ctrlKey||event.metaKey)&&selectedPart&&['d','g'].includes(event.key.toLowerCase())){
        event.preventDefault();
        if(event.repeat)return;
        if(event.key.toLowerCase()==='d')duplicate();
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
        const next=chosen.length>1?transformSelection(layout,chosen,delta.x,delta.z):nudgePart(layout,selectedPart,event.key,heading);
        if(!next) {tell('No space in that direction');return;}
        apply(next);
        selectOne(selectedPart);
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
      if(event.ctrlKey && event.key.toLowerCase()==='z' && history.length) {
        event.preventDefault();
        apply(history[history.length-1],true);
      }
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });

  function holeSummary(holes?:string[]) {
    if(!holes) return;
    if(holes.length<=4) return holes.join(' → ');
    const n=holes.length/2;
    return [0,n].map(i=>holes[i]+' – '+holes[i+n-1]).join(' · ');
  }
  function contactPlane(e:React.PointerEvent,offset=0){
    const engine=scene.current!;
    const top=engine.ground(e.nativeEvent,deckTop+offset);
    return deckAt(layout,top)?top:engine.ground(e.nativeEvent,offset);
  }
  function previewMount(key:string,e:React.PointerEvent) {
    const next=snapMount(layout,key,contactPlane(e,8));
    guideTo(next?.parts[key].holes??[]);
    return next;
  }
  function aimItem(item:Item,e:React.PointerEvent) {
    if(item==='wire') {
      highlight(scene.current!.snapSocket(e.nativeEvent,layout));
    } else if(isMountable(item)) {
      const next=previewMount(nextId(layout,item),e);
      tell(holeSummary(next?.parts[nextId(layout,item)].holes) ?? 'Aim at matching free holes');
    }
  }
  function drop(item:Item,e:React.PointerEvent) {
    const engine=scene.current!;
    const id=engine.snapSocket(e.nativeEvent,layout);
    if(item==='wire') {
      if(id && occupied(id)<0) {clickSocket(id);add(undefined);}
      else tell('Start the jumper on a free socket.');
      return;
    }
    const key=nextId(layout,item);
    const target=contactPlane(e,8);
    let next=snapMount(layout,key,target) ??
      place(layout,key,isChassis(item)?engine.ground(e.nativeEvent,deckTop):contactPlane(e));
    const large=item==='dfPlayer'||item==='sdModule'||item==='speaker'||isChassis(item)||item==='wheel'||item==='ttMotor'||item==='driver'||isCarrier(item)||isHolder(item)||item==='buck'||item==='relay'||item==='sonar'||item==='servo'||item==='lcd'||item==='halfboard'||item==='fullboard';
    if(!next && isCarrier(item) && Object.entries(layout.parts).some(([k,p])=>{
      if(!isBoard(k) || p.hidden) return false;
      const [w,d]=boundsOf(k,p.turn);
      return Math.abs(p.x-target.x)<w && Math.abs(p.z-target.z)<d;
    })) {
      tell('Aim across the centre gap with '+headerBoards[item].left.length+' free columns.');
      return;
    }
    if(!next && large) {
      // A standard board can exceed the initial viewport. Find the closest
      // clear work surface, then fit the camera to include the new board.
      const target=contactPlane(e);
      const frame=deckAt(layout,target);
      let best=Infinity;
      for(let x=-150;x<=150;x+=5) for(let z=-135;z<=135;z+=5) {
        const distance=Math.hypot(x-target.x,z-target.z);
        if(distance>=best) continue;
        const trial=place(layout,key,{x,z},0,true);
        if(trial&&(!frame||trial.parts[key].deck===frame)) {best=distance;next=trial;}
      }
    }
    if(next) {
      apply(next);
      select(key);
      if(large&&!next.parts[key].deck) engine.fit(!isChassis(item) && item!=='ttMotor' && item!=='wheel' && item!=='driver' && item!=='servo' && item!=='sonar');
    } else tell('Choose an open spot or a free pair of holes.');
  }
  function down(e:React.PointerEvent<HTMLDivElement>) {
    if(status || e.button!==0 || drag.current || heldButton.current) return;
    const engine=scene.current!;
    // Pointer capture prevents the browser from moving focus out of search.
    canvas.current?.focus({preventScroll:true});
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
      heldButton.current={key:target.button,pointer:e.pointerId};
      e.currentTarget.setPointerCapture(e.pointerId);
      select(target.button.split(':')[0]);
      highlight('');
      press(target.button,true);
      tell(target.button.includes(':')?target.button.split(':')[1]+' held':'Pressed · Contacts closed');
      return;
    } else if(typeof target==='object' && 'dial' in target && target.dial) {
      drag.current={...start,dial:target.dial,initial:layout.parts[target.dial].wiper??50};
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
    if(status || heldButton.current) return;
    const engine=scene.current!;
    const d=drag.current;
    if(d && d.id!==e.pointerId) return;
    if(d && 'dial' in d) {
      const delta=e.clientX-d.x+d.y-e.clientY;
      const percent=Math.min(100,Math.max(0,Math.round((d.initial+delta/2)*10)/10));
      if(percent!==(layout.parts[d.dial].wiper??50)) {
        adjustDial(d.dial,percent,!d.changed);
        d.changed=true;
        tell('Wiper '+percent+'%');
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
      bends.splice(d.slot,d.replace?1:0,{
        x:Math.max(-240,Math.min(240,point.x)),
        z:Math.max(-165,Math.min(165,point.z))
      });
      wires[d.index]={...wire,bends};
      d.result={...layout,wires};
      engine.update(d.result);
      tell('Release to set bend');
      return;
    }
    if(adding && !d) {aimItem(adding,e);return;}
    if(d && 'part' in d) {
      const p=engine.ground(e.nativeEvent);
      const old=layout.parts[d.part];
      const dx=p.x-d.origin.x,dz=p.z-d.origin.z;
      highlight('');
      const moving={x:old.x+dx,z:old.z+dz};
      const top=engine.ground(e.nativeEvent,deckTop);
      const onDeck=deckAt(layout,top);
      const next=chosen.length>1?transformSelection(layout,chosen,dx,dz):
        previewMount(d.part,e) ?? place(layout,d.part,!old.deck&&!isChassis(d.part)&&onDeck?top:moving);
      d.result=next;
      engine.update(next ?? layout);
      tell(next ? holeSummary(next.parts[d.part].holes) ?? 'Move '+d.part : 'Space occupied');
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
      {wire:{a:start,b:'',color:layout.wires[index]?.color ?? color,flat:layout.wires[index]?.flat},point});
    const length=Math.round(engine.position(start).distanceTo(point));
    tell(id && !free && id!==start?'Socket occupied':start+' → '+(free?id:'choose a socket')+' · '+length+' mm span');
  }
  function up(e:React.PointerEvent<HTMLDivElement>) {
    releaseButton(e.pointerId);
    const d=drag.current;
    if(!d || d.id!==e.pointerId) return;
    drag.current=null;
    scene.current!.controls.enabled=true;
    if('dial' in d) {tell('Drag knob to adjust · Drag case to move');return;}
    if('part' in d) {
      guideTo([]);
      if(d.result && Math.hypot(d.x-e.clientX,d.y-e.clientY)>3) apply(d.result);
      else scene.current?.update(layout);
      selectOne(d.part);
      tell(!d.result && Math.hypot(d.x-e.clientX,d.y-e.clientY)>3?'Space occupied':'');
      return;
    }
    if('slot' in d) {
      if(d.result) apply(d.result);
      else scene.current!.update(layout);
      select(d.index);
      tell('Drag wire to bend · Backspace to delete');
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
    tell(item==='wire'?'Choose a free socket':'Click to add a new part');
  }
  function flipBoard(key:string) {
    const p=layout.parts[key];
    apply({...layout,parts:{...layout.parts,[key]:{...p,flipped:!p.flipped}}});
    select(key);
  }
  function empty() {
    const next=structuredClone(initial);
    next.flat=layout.flat;
    next.wires=[];
    for(const key of parts) next.parts[key]={x:0,z:0,hidden:true};
    apply(next);
    scene.current?.fit();
  }
  return <div className="bench" style={{gridTemplateColumns:(library?'clamp(184px,18vw,246px) ':'')+'minmax(0,1fr)'+(inspector?' 205px':'')}}>
    {library && <aside className="library" aria-label="Components">
      <h2>Components</h2>
      <LibrarySearch label="Search components" placeholder="Find a part" value={query} change={search}
        submit={()=>{if(matches[0])startAdding(matches[0][0])}}/>
      <div className="model-grid">
        {matches.map(([item,name,url])=><button key={item} disabled={!!status}
          aria-pressed={adding===item} title={'Drag to place '+name}
          onPointerDown={e=>{
            if(e.button!==0)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            startAdding(item);
          }}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
            setGhost({x:e.clientX,z:e.clientY});
            aimItem(item,e);
          }}
          onPointerCancel={cancel}
          onPointerUp={e=>{
            setGhost(undefined);
            const r=canvas.current!.getBoundingClientRect();
            if(adding && e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom)drop(item,e);
          }}
          onClick={e=>{if(!e.detail)startAdding(item)}}>
          <img src={url} draggable={false} alt=""/>{name}
        </button>)}
      </div>
      {!matches.length && <p className="aside-note">No matching components</p>}
      <p className="aside-note">Drag from here to add a part. Drag a model on the circuit to move it.</p>
      <button className="empty-bench" onClick={empty}>Clear workspace</button>
    </aside>}
    {ghost && adding && !guide.length && !hover && <img className="model-ghost" alt="" style={{left:ghost.x,top:ghost.z}} src={catalog.find(([key])=>key===adding)![2]}/>}
    <div className="bench-tools">
      <WireColors color={color} change={value=>{setColor(value);select(-1)}}/>
      <div className="bench-tool-group">
        <button aria-label={selectedProperties?.holes && selectedKind && isCarrier(selectedKind)?"Rotate 180 degrees":"Rotate 90 degrees"} aria-keyshortcuts="R" disabled={!selectedPart}
          title={selectedProperties?.holes && selectedKind && isCarrier(selectedKind)?'Rotate 180° across the trench':selectedPart?'Rotate 90° (R) · Shift+R for reverse':'Select a component to rotate'}
          onClick={()=>rotate()}><RotateCw/>Rotate</button>
        <button title="Undo (Ctrl+Z)" disabled={!history.length} onClick={()=>apply(history[history.length-1],true)}><Undo2/>Undo</button>
        <button disabled={!layout.wires.length} onClick={()=>apply({...layout,wires:[]})}><Trash2/>Clear wires</button>
        <button disabled={!layout.wires.length} onClick={()=>apply(setWireHeight(layout,true))}
          title="Route flat wires around parts and keep existing manual bends">Route wires</button>
      </div>
      <div className="bench-tools-right">
        {!!chosen.length&&<button onClick={duplicate} title="Duplicate selection · Ctrl+D">Duplicate</button>}
        {chosen.length>1&&<button onClick={()=>apply(groupSelection(layout,chosen))} title="Group · Ctrl+G">Group</button>}
        {chosen.some(k=>layout.parts[k]?.group)&&<button onClick={()=>apply(groupSelection(layout,chosen,true))}>Ungroup</button>}
        {Object.entries(layout.parts).some(([id,p])=>isChassis(id)&&!p.hidden)&&
          <button onClick={()=>scene.current?.resetMotion()}>Reset position</button>}
        {!!result.esp.length && !running && <button onClick={power} title="Test GPIO manually without a sketch">DC power</button>}
        <ExamplesMenu
          blink={()=>{setFailed(new Set());apply(initial);scene.current?.fit()}}
          power={()=>{setFailed(new Set());apply(powerExample());scene.current?.fit(true)}}
          loadExample={loadExample}
          lcdDisabled={!!status}
        />
      </div>
    </div>
    <div className="bench-main">
      <div className="bench-view" onPointerDownCapture={down} onPointerMove={move} onPointerUp={up}
        onPointerCancel={cancel} onLostPointerCapture={e=>{releaseButton(e.pointerId);if(drag.current?.id===e.pointerId)cancel()}}
        onPointerLeave={()=>{highlight('');guideTo([]);if(pending&&!drag.current)scene.current?.update(layout)}}>
        <canvas tabIndex={-1} ref={canvas} aria-label="3D circuit" />
        {visibleSockets.map(({id})=><button hidden={!!status || (!guide.includes(id) && !available(layout,byId.get(id)!))} data-guide={guide.includes(id)} key={id} data-socket={id} data-hover={hover===id}
          data-caption={hover===id && stripNames.has(net(id))?id+' · '+stripNames.get(net(id)):id}
          aria-label={id} onClick={()=>clickSocket(id)} onFocus={()=>highlight(id)} onBlur={()=>highlight('')}/>)}
        {bursts.map(key=><i key={key} data-burst={key} className="led-burst" aria-hidden="true"/>)}
        {status && <span className="bench-status">{status}</span>}
      </div>
      <div className={'bench-hud'+(hudOpen?' open':'')} role="toolbar" aria-label="Viewport and wire controls">
        <button type="button" className="hud-toggle" aria-expanded={hudOpen} aria-label={hudOpen?'Hide view and wire controls':'Show view and wire controls'} title={hudOpen?'Hide controls':'View & wire controls'} onClick={()=>setHudOpen(!hudOpen)}>
          <svg className="hud-dots" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle cx="5" cy="5" r="1.7" fill="currentColor" />
            <circle cx="11" cy="5" r="1.7" fill="currentColor" />
            <circle cx="5" cy="11" r="1.7" fill="currentColor" />
            <circle cx="11" cy="11" r="1.7" fill="currentColor" />
          </svg>
        </button>
        {hudOpen && <>
          <span className="hud-sep" aria-hidden="true" />
          <div className="hud-group" role="group" aria-label="Camera views">
            <button onClick={()=>scene.current?.fit(true)}><ArrowUp/>Top</button>
            <button onClick={()=>scene.current?.fit()}><Box/>Orbit</button>
          </div>
          <span className="hud-sep" aria-hidden="true" />
          <div className="hud-group hud-zoom" role="group" aria-label="Zoom">
            <button title="Zoom out" aria-label="Zoom out" onClick={()=>scene.current?.zoom(.8)}><Minus/></button>
            <button title="Zoom in" aria-label="Zoom in" onClick={()=>scene.current?.zoom(1.25)}><Plus/></button>
            <button title="Fit all" aria-label="Fit all" onClick={()=>scene.current?.fit()}><Maximize/></button>
          </div>
          <span className="hud-sep" aria-hidden="true" />
          <div className="wire-height" role="group" aria-label="All jumper wires">
            <span>Wires</span>
            <div className="wire-height-track">
              {[true,false].map(flat=><button key={String(flat)}
                aria-pressed={!!layout.flat===flat && layout.wires.every(w=>(w.flat??flat)===flat)}
                title={flat?'Route all jumpers along the surface':'Raise all jumpers above the circuit'}
                onClick={()=>apply(setWireHeight(layout,flat))}>{flat?'Flat':'Raised'}</button>)}
            </div>
          </div>
        </>}
      </div>
      {(fault || failed.size>0) && <div role="alert" className="dc-alert">{fault || damage}
        {!fault && !powered && <button onClick={()=>setFailed(new Set())}>Replace failed parts</button>}</div>}
      {!fault && !!unusedServoPins.length && <div className="dc-alert servo-signal-alert" role="status">
        {unusedServoPins.join(', ')} · Servo pulses detected. No powered servo receives them.
        {result.displays.some(display=>display.power) && <small>The LCD shows text sent by the sketch.</small>}
      </div>}
      <div className="bench-feedback" role="status">
        {[...result.uno,...result.esp].filter(r=>r.issue).map(r=><strong key={r.key}>{r.key} · {r.issue}</strong>)}{blocked&&<strong>Chassis blocked by obstacle</strong>}{hover && <strong>{hover}</strong>}
        {selectedLED && <strong>{powered?selectedLED.volts.toFixed(2)+' V · '+selectedLED.ma.toFixed(1)+' mA':'Vf '+(ledProfile(selectedProperties.ledColor).knee+ledLimits.dynamicOhms*.02).toFixed(2)+' V at 20 mA'}</strong>}
        {chosen.length>1?<span>{chosen.length} components selected · Drag or use arrows · Ctrl+D duplicate</span>:selectedPart ? (selectedKind && isCarrier(selectedKind)?headerBoards[selectedKind].name:isChassis(selectedPart)?selectedKind==='chassisTwo'?'2WD chassis':'4WD chassis':selectedPart.toUpperCase())+(mounted?' + mounted parts':'')+' · '+(notice || 'Shift+click to select · Arrows to move · Backspace to delete')
          : selectedWire ? selectedWire.a+' → '+selectedWire.b+' · Backspace to delete'
          : notice || (pending?pending+' → choose a socket':layout.arm && running && !dc ?
            armKeys.map((key,i)=>{
              const servo=result.servos.find(s=>s.key===key);
              const target=servoCommands.get(key);
              return <span key={key} title="Servo signal target">{jointNames[i]} {servo?.issue ||
                (servo?.pin===undefined?'Disconnected':channelName(servo.pin,drives)+' · '+
                  (target===undefined?'No pulse':target+'°'))}</span>;
            }) : 'Drag a part or connect two sockets')}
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
        {selectedWire && <button className="wire-override" onClick={()=>{
          apply(setWireHeight(layout,!wireFlat,selected));select(selected);
        }}>{wireFlat?'Raise wire':'Lay flat'}</button>}
        {selectedKind==='led' && <LedColorField color={selectedProperties.ledColor??'red'} change={ledColor=>setPartOptions({ledColor})}/>}
        {selectedKind==='resistor' && <ResistorValueField key={selectedPart+'-'+selectedProperties.resistance}
          ohms={selectedProperties.resistance??defaultOhms} change={resistance=>setPartOptions({resistance})}/>}
        {selectedKind && isCarrier(selectedKind) && !selectedProperties.holes && <button onClick={()=>flipBoard(selectedPart)}>Flip board</button>}
        {selectedPart && kindOf(selectedPart)==='lcd' && <button onClick={()=>flipBoard(selectedPart)}>Flip LCD</button>}
        {selectedPart && (selectedKind==='led'||selectedKind==='resistor'||selectedKind==='capacitor'||selectedKind==='diode'||isBuzzer(selectedPart)) && layout.parts[selectedPart]?.holes && <button title="Reverse leads in the same holes" onClick={()=>rotate(2)}>180°</button>}
        {(selectedWire || selectedPart) && <button aria-label="Delete selection" title="Delete selection (Backspace)" onClick={deleteSelection}><Trash2/></button>}
        {!!layout.wires[selected]?.bends?.length && <button onClick={()=>{
          const wires=[...layout.wires];
          wires[selected]={...wires[selected],bends:[]};
          apply({...layout,wires});
        }}>Straighten</button>}
        {(pending || selectedWire || selectedPart) && <button aria-label="Cancel" onClick={cancel}><X/></button>}
      </div>
    </div>
    {inspector && <aside className="bench-list" ref={monitorList}>
      {Object.entries(layout.parts).filter(([id,p])=>kindOf(id)==='microSd'&&!p.hidden).map(([id,p])=>
        <section className="lcd-monitor" key={id}>
          <h2>Piflow microSD {id.slice(7)||'1'} <small>4 GB</small></h2>
          <p>{p.reader?'Inserted in '+p.reader:'Drag onto the metal slot to insert.'}</p>
          <p>Web Preview → Files to manage local files.</p>
        </section>)}
      {result.players.map(r=><section key={r.key} className="lcd-monitor">
        <h2>DFPlayer Mini <small>9600 baud</small></h2>
        <p>{powered?r.volts.toFixed(2)+' V · '+r.ma.toFixed(1)+' mA':'Power off'}</p>
        <p>{powered&&r.issue?r.issue:!r.card?'Insert a microSD into the player':!r.speaker?'Connect speaker across SPK1 and SPK2':powered?tracks[r.speaker]||(r.routes.length?'Ready':'Check Uno/Nano UART wiring'):'Card inserted'}</p>
        <p>Arduino TX → 1 kΩ → RX · TX → Arduino RX</p>
      </section>)}
      {result.readers.map(r=><section key={r.key} className="lcd-monitor">
        <h2>MicroSD module {r.key.slice(8)||'1'} <small>SPI</small></h2>
        <p>{powered?r.volts.toFixed(2)+' V':'Power off'} · {r.inserted?'Card inserted':'No card'}</p>
        <p>Files in Web Preview · Uno/Nano read &amp; write · ESP read only</p>
      </section>)}
      {result.esp.map(r=><EspMonitor key={r.key} reading={r} point={layout.parts[r.key]} powered={powered}
        program={!!drives?.some(b=>b.key===r.key) || esp?.key===r.key || (avr?.key===r.key&&avr.firmware)} change={patch=>adjustDevice(r.key,patch)} flip={()=>flipBoard(r.key)}/>)}
      {result.uno.map(board=><section className="lcd-monitor" key={board.key}>
        <h2>{board.key.toUpperCase()} <small>Power and GPIO</small></h2>
        <button onClick={()=>adjustDevice(board.key,{usb:layout.parts[board.key].usb===false})}>USB · {layout.parts[board.key].usb===false?'Off':'On'}</button>
        <p>{board.volts.toFixed(2)} V · {board.total.toFixed(1)} mA GPIO</p>
        {board.contacts.filter(c=>c.ma>.05).map(c=><p key={c.pin}>D{c.pin} · {c.ma.toFixed(1)} mA{c.overload?' · Overload':''}</p>)}
        {board.issue&&<strong>{board.issue}</strong>}
        <p>External supply requires common GND. Output resistance and current warnings are simulated.</p>
      </section>)}
      {result.devices.map(r=><PowerMonitor key={r.key} reading={r} powered={powered}
        point={layout.parts[r.key]} change={(patch,remember)=>adjustDevice(r.key,patch,remember)}/>)}
      {result.trimmers.map(({key,percent,volts,inputs})=><section key={key} className="lcd-monitor servo-monitor">
        <h2>{key.toUpperCase()} <small>103 · 10 kΩ</small></h2>
        <label>Wiper <output>{percent}%</output>
          <input type="range" min="0" max="100" step="0.1" value={percent} aria-label={key+' wiper'}
            onPointerDown={e=>{cancel();e.currentTarget.setPointerCapture(e.pointerId);sliding.current=false;}}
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
      {result.servos.length>0 && <section className="lcd-monitor servo-monitor">
        <h2>Servo sound
          <button onClick={servoSound.toggle} aria-label={servoSound.muted?'Unmute servos':'Mute servos'}>{servoSound.muted?'Unmute':'Mute'}</button>
        </h2>
        {servoSound.blocked&&<button onClick={servoSound.enable}>Enable servo audio</button>}
        <label>Volume <output>{Math.round(servoSound.volume*100)}%</output>
          <input aria-label="Servo sound volume" type="range" min="0" max="1" step=".05"
          value={servoSound.volume} onChange={e=>servoSound.setVolume(e.target.valueAsNumber)}/></label>
      </section>}
      {buzzers.length>0 && <section className="lcd-monitor">
        <h2>{buzzers.some(b=>b.speaker)?'Audio':'Buzzers'}</h2>
        <button onClick={sound.toggle} aria-pressed={sound.muted}>{sound.muted?'Unmute':sound.blocked?'Enable audio':'Mute'}</button>
        {buzzers.map(b=><div key={b.key}>
          <p><b>{b.speaker?'Speaker':b.active?'Active':'Passive'} {b.key.match(/\d+$/)?.[0]??'1'}</b> · {b.speaker&&tracks[b.key]?tracks[b.key]:b.hz?b.hz+' Hz':'Silent'}</p>
          {b.rms?<p>{b.volts.toFixed(3)} V RMS · {b.ma.toFixed(1)} mA RMS
            <br/>{(b.watts*1000).toFixed(1)} mW · {b.impedance?b.impedance.toFixed(1)+' Ω effective':'Idle'}</p>:
            <p>{b.volts.toFixed(2)} {b.ac?'Vpp':'V'} · ~{b.ma.toFixed(1)} mA{b.ac?' peak':''}</p>}
          {b.issue && !(b.speaker&&tracks[b.key]) && <p>{b.issue}</p>}
          {b.overload && <p>High pin load · Check drive current</p>}
          {!running && <p>{b.speaker?'8 ohm speaker - use tone() with a series resistor or amplifier':b.active?'5 V DC · + to supply, − to GND':'1.5 Vpp nominal · Use tone() with a series resistor'}</p>}
        </div>)}
      </section>}
      {buttonParts.map(key=><section key={key} className="lcd-monitor">
        <h2>{key.toUpperCase()} <small>Momentary switch</small></h2>
        <p>Hold the cap to press. Drag the case to move.</p>
        <button aria-pressed={pressed.has(key)} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);press(key,true)}}
          onLostPointerCapture={()=>press(key,false)} onPointerUp={()=>press(key,false)}
          onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();press(key,true)}}}
          onKeyUp={e=>{if(e.key===' '||e.key==='Enter') press(key,false)}}
          onBlur={()=>press(key,false)}>{pressed.has(key)?'Pressed · Closed':'Hold to press'}</button>
      </section>)}
      {result.sonars.map(sensor=><section key={sensor.key} className="lcd-monitor servo-monitor">
        <h2>{sensor.key.toUpperCase()} <small>HC-SR04</small></h2>
        <strong>{sensor.issue || (!powered?'Wired · Power off':'TRIG D'+sensor.trig+' · ECHO D'+sensor.echo)}</strong>
        <p>VCC · TRIG · ECHO · GND</p>
        <label>Target distance <output>{sensor.distance===null?'No target':sensor.distance+' cm'}</output>
          <input type="range" min={sonarRange.min} max={sonarRange.max} value={sensor.distance??50}
            aria-label={sensor.key+' target distance'} disabled={sensor.distance===null}
            onChange={e=>setDistances({...distances,[sensor.key]:Number(e.target.value)})}/>
        </label>
        <button onClick={()=>setDistances({...distances,[sensor.key]:sensor.distance===null?50:null})}>
          {sensor.distance===null?'Add target':'Remove target'}
        </button>
      </section>)}
      {rgbParts.map(key=><section key={key} className="lcd-monitor rgb-monitor">
        <h2>{key.toUpperCase()} <small>Common cathode</small></h2>
        <dl>{rgbReadings.filter(reading=>reading.part===key).map(reading=><div key={reading.key}>
          <dt>{reading.channel}</dt>
          <dd>{failed.has(reading.key)||powered&&reading.state==='Burned out'?'Burned out':
            powered?reading.ma.toFixed(1)+' mA · '+reading.state:'Off'}</dd>
        </div>)}</dl>
        <p>Use a separate series resistor for each colour.</p>
      </section>)}
      {layout.arm&&<section className="lcd-monitor">
        <h2>4-DOF Robot Arm</h2>
        <p>Base · Shoulder · Elbow · Gripper</p>
        <p>Box positions · 66°, 90°, 114°</p>
        <p>Try <code>90,90,0,0</code> then close the claw to 90° and raise the elbow. Open to 0° to drop.</p>
        <button onClick={()=>scene.current?.resetBoxes()}>Reset boxes</button>
      </section>}
      {result.servos.map(s=>{
        const command=servoCommands.get(s.key);
        return <section key={s.key} className="lcd-monitor servo-monitor">
          <h2>{layout.arm&&jointNames[armKeys.indexOf(s.key)]||s.key.toUpperCase()} <small>SG90 · 180°</small></h2>
          <strong>{s.issue || (!powered?'Wired · Power off':command===undefined?'Waiting for pulses on '+channelName(s.pin!,drives):channelName(s.pin!,drives)+' · Target '+command+'°')}</strong>
          <label>Mechanical load <output>{layout.parts[s.key].loadPercent??0}%</output>
            <input type="range" min={0} max={100} value={layout.parts[s.key].loadPercent??0} onPointerDown={()=>sliding.current=false}
              onChange={e=>{adjustDevice(s.key,{loadPercent:e.target.valueAsNumber},!sliding.current);sliding.current=e.target.matches(':active')}}/>
          </label>
          {powered&&<p>{s.ma.toFixed(1)} mA est.{command!==undefined&&s.stalled?' · Stalled':''}</p>}
          {powered && command===undefined && <p>Shaft angle unavailable</p>}
          <p>{powered?s.volts.toFixed(2):'0.00'} V · Brown GND · Red VCC<br/>Orange SIG → {s.pin===undefined?'Controller pin':channelName(s.pin,drives)}</p>
          {!powered && <label>Preview angle <output>{previewAngles[s.key]??90}°</output>
            <input type="range" min="0" max="180" aria-label={s.key+' preview angle'}
              value={previewAngles[s.key]??90} onChange={e=>previewServo({...previewAngles,[s.key]:Number(e.target.value)})}/>
          </label>}
        </section>;
      })}
      {result.displays.map(d=>{
        const f=frames?.[d.key];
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
            <p>VCC → {carrier.kind==='nodeMcu'?'5V':'VIN'} · GND → GND<br/>SDA → GPIO{esp?.sda??21} · SCL → GPIO{esp?.scl??22}</p>
            <p>Simulation assumes 3.3 V I²C levels. Use level shifting with 5 V pull-ups on hardware.</p>
          </> : <p>VCC → 5V · GND → GND<br/>SDA → A4 · SCL → A5</p>}
          <p>Use LCD I²C in Blocks and run the sketch for your selected board. Restart after reconnecting power.</p>
        </section>;
      })}
      {powered&&result.thermal.filter(t=>kindOf(t.key)!=='resistor'&&(t.key===selectedPart||t.temperature>=85)).map(t=>
        <section key={t.key} className="lcd-monitor">
          <h2>{t.key} · Thermal</h2>
          <p>{t.temperature.toFixed(1)} °C est. · {t.watts.toFixed(3)} W heat</p>
          {t.temperature>=85&&<strong>{t.burned?'Failed open':'Overheating'}</strong>}
        </section>)}
      {powered&&result.resistors.filter(r=>r.key===selectedPart||r.watts>.25||r.temperature>=100).map(r=>
        <section key={r.key} className="lcd-monitor"><h2>{r.key.toUpperCase()} <small>¼ W</small></h2>
          <p>{r.watts.toFixed(3)} W · {r.temperature.toFixed(1)} °C est.</p>
          {(r.watts>.25||r.temperature>=100)&&<strong>Resistor overload</strong>}
        </section>)}
      {lights.length>0 && <><h2>LED circuit</h2>
      <p className="rating">Nominal LED profiles · {ledLimits.maxMA} mA max</p>
      {lights.map(l=><section key={l.key} className="reading" data-state={failed.has(l.key)?'Burned out':powered?l.state:'Off'}>
        <strong>{l.key.toUpperCase()} · {ledProfile(layout.parts[l.key].ledColor).label} · {failed.has(l.key)?'Burned out':powered?l.state:'Off'}</strong>
        <span>{powered?l.volts.toFixed(2):'0.00'} V across LED · {powered?l.ma.toFixed(1):'0.0'} mA</span>
        {powered && l.source && <span>Source {l.source.replace('3V3','3.3 V')}</span>}
        {failed.has(l.key) && <button disabled={powered} onClick={()=>setFailed(new Set([...failed].filter(k=>k!==l.key)))}>Replace LED</button>}
      </section>)}
      {failed.size>0 && <p>Stop power and check the circuit before replacing failed parts.</p>}
      {!powered && <p>{result.esp.length?'Select the matching board below to run a sketch. Use DC power for manual GPIO.':'Use DC power for 5V and 3V3 without code.'}</p>}
      </>}
      <h2>Jumpers <small>{layout.wires.length}</small></h2>
      {layout.wires.map((wire,i)=><div key={i}>
        <button aria-pressed={selected===i} onClick={()=>{cancel();select(i)}}><i style={{background:wire.color}}/>{wire.a} → {wire.b}</button>
        <button aria-label={'Remove '+wire.a+' to '+wire.b} onClick={()=>remove(i)}><Trash2/></button>
      </div>)}
      {!layout.wires.length && <p>Choose a wire color, then drag from a socket to another.</p>}
      {!result.displays.length && !result.servos.length && <><h3>Breadboard</h3>
      <p>A–E and F–J form separate groups of five for each number. Each + or − rail is continuous and independent. Wire it to a supply. Hover to trace.</p></>}
      <h3>Controls</h3>
      <p>Click one socket, then another to connect. The green ring shows where the plug will land.</p>
      <p>Drag a wire to bend it or a plug to reconnect it. Select a wire or part and press Backspace or Delete to remove it.</p>
      <p>Use the arrow keys to move a selected part one hole at a time. Shift+click parts to select several. Ctrl+D duplicates, Ctrl+G groups, Ctrl+Shift+G ungroups. Press R to rotate a part or Shift+R to reverse. Drag empty space to orbit. Right-drag to pan. Scroll to zoom. Esc cancels wiring.</p>
      <p>Save the project to keep this circuit with its code and blocks.</p>
    </aside>}
  </div>;
}

function ExamplesMenu({blink,power,loadExample,lcdDisabled}:{blink:()=>void;power:()=>void;loadExample:(example:'carTwo'|'carFour'|'arm'|'lcd'|'espDev'|'nodeMcu'|'espLcd'|'nodeLcd'|'nano'|'nanoLcd')=>boolean;lcdDisabled:boolean}) {
  const [open,setOpen]=useState(false);
  const menu=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node)) setOpen(false);};
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&open){setOpen(false);trigger.current?.focus();}
    };
    window.addEventListener('pointerdown',outside);
    window.addEventListener('keydown',key);
    return()=>{
      window.removeEventListener('pointerdown',outside);
      window.removeEventListener('keydown',key);
    };
  },[open]);
  return <div className="bench-examples-menu" ref={menu} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}>
    <button className="bench-tool-pill" type="button" ref={trigger} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <BookOpen />Examples<ChevronDown className="examples-chevron" />
    </button>
    {open && <div className="examples-dropdown" role="menu" aria-label="Examples">
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('carTwo');}}>2WD Robot Car</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('carFour');}}>4WD Robot Car</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('arm');}}>4-DOF Robot Arm</button>
      <button type="button" role="menuitem" onClick={()=>{setOpen(false);blink();}}>Blink example</button>
      <button type="button" role="menuitem" onClick={()=>{setOpen(false);power();}}>5V example</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} title="Load the LCD 1602 wiring and example blocks" onClick={()=>{setOpen(false);loadExample('lcd');}}>Uno LCD</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('espLcd');}}>ESP32 DevKit LCD</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('nodeLcd');}}>NodeMCU LCD</button>
      <button type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample('nanoLcd');}}>Arduino Nano LCD</button>
      {(['espDev','nodeMcu','nano'] as const).map(kind=>
        <button key={kind} type="button" role="menuitem" disabled={lcdDisabled} onClick={()=>{setOpen(false);loadExample(kind);}}>
          {kind==='espDev'?'ESP32 DevKit':kind==='nano'?'Arduino Nano':'NodeMCU'} Blink
        </button>)}
    </div>}
  </div>;
}
