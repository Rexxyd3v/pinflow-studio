import {roomLux} from '../circuit/room.ts';
import {pcaPort,tftPins} from '../circuit/controllerModules.ts';
import {isStrip,stripPin} from '../circuit/pinStrip.ts';
import {remoteSignal} from './irRemote.ts';
import {keypadContacts,keypadSocket} from './keypad.ts';
import {isSensor,sensors,sensorOutput,sensorValues,soilInput,outputOhms,type SensorKind} from './sensors.ts';
import {channel,isTransistor,transistorTypes,type TransistorSpec,type Region} from './transistors.ts';
import {clockedLogic,evaluateGate,isLogic,logicChips,logicId,schmittInput,type LogicKind,type LogicLevel} from './logicIC.ts';
import {a4988Id,a4988Rows,microsteps,phaseCurrents} from './a4988.ts';
import {solderLinks} from '../circuit/perfboard.ts';
import {cellValues} from '../circuit/scaleKit.ts';
import {trackInputs} from '../robotics/lineTrack.ts';
import {resistance as equivalentResistance} from './instruments.ts';
import {boardProtection,routedOhms,pwmRipple,spread,thermalStep,wireTemperature} from './physicalEffects.ts';
import {silence,bridgeLoad,coilResistance,type AudioLoad} from './speaker.ts';
import {cellVoltage,cellResistance,initialCapacity,pinLoads,filteredPwm} from './electronics.ts';
import {wireRoutes} from '../simulation/i2c.ts';
import {avrWidth,avrName,channelStride,outputMode,avrPin,signals,serialRoutes,type BoardDrive} from '../boards/boardSignals.ts';
import {stampEsp,readEsp} from '../boards/esp/espCircuit.ts';
import {isCarrier,headerPins,type GpioMode} from '../boards/esp/espPins.ts';
import {defaultOhms,ledLimits,ledProfile,resistorPackage} from './componentValues.ts';
import type {DigitalWiring} from './digital.ts';
import type {LcdBus,LcdFrames,EspI2c} from './lcd.ts';
import {advanceMotor,capacityOf,capacitorEsr,motorModel,stampPart,readPart,stepSeconds,type Controls,type Charge,type Element,type PowerReading} from './powerParts.ts';
import { worldPoint,isOled,oledId,oledPins,dfPins,sdPins,isHolder,isPowerPart,trimmerPins,buzzerPins,kindOf, net, pin, rgbChannels, type Layout } from '../circuit/bench.ts';

// Piecewise-linear LED profiles. Bench faults are simulated
// open circuits, not estimates of junction temperature or failure time.
export type Reading={key:string;volts:number;ma:number;state:'Off'|'On'|'Reversed'|'Bypassed'|'Burned out';source?:string;part?:string;channel?:typeof rgbChannels[number]};
type Branch={key:string;a:string;b:string;kind:Element['kind']|'speaker'|'dfPlayer'|'sdModule'|'activeBuzzer'|'passiveBuzzer'|'led'|'resistor'|'lcd'|'servo'|'sonar';ohms:number;knee:number;limit?:number;part?:string;channel?:typeof rgbChannels[number]};

export type AvrTarget={key:string;firmware:boolean;pullups?:number};
export function solveDC(layout:Layout,outputs=0,driven=outputs,failed:ReadonlySet<string>=new Set(),frames:LcdFrames={},pressed:ReadonlySet<string>=new Set(),distances:Readonly<Record<string,number|null>>={},charge:Charge={},dt=stepSeconds,i2c?:EspI2c,avr?:AvrTarget,boards?:readonly BoardDrive[],pwm?:Record<number,number>) {
  if(layout.physics?.lineTrack)layout=trackInputs(layout,charge);
  if(boards?.some(b=>b.esp)){
    const parts={...layout.parts};
    for(const b of boards)if(b.esp&&parts[b.key])parts[b.key]={...parts[b.key],gpio:b.esp.gpio};
    layout={...layout,parts};
  }
  // A thermal trip remains open until the part is replaced. The bench
  // keeps the failed set when the supply is switched off.
  const trips=Object.keys(charge).filter(id=>id.endsWith(':burned')&&charge[id]===1);
  if(trips.length)failed=new Set([...failed,...trips.map(id=>id.slice(0,-7))]);
  // A burnt AVR driver remains high impedance until the component is reset.
  // Mask it before deriving both electrical sources and peripheral routes.
  if(failed.size){
    const masks=new Map<string,number>();
    for(const id of failed){
      const match=/^((?:unoWifi|uno|mega|nano)\d*):io(\d+)$/.exec(id);
      if(match&&Number(match[2])<32)masks.set(match[1],(masks.get(match[1])??0)|(1<<Number(match[2])));
    }
    if(masks.size||boards?.some(b=>b.extended)){
      boards=boards?.map(b=>{
        const mask=masks.get(b.key);
        const drive=mask?{...b,driven:b.driven&~mask,pullups:(b.pullups??0)&~mask}:b;
        return !b.extended?drive:{...drive,extended:b.extended.map((v,i)=>failed.has(b.key+':io'+(i+32))?0:v)};
      });
      const key=avr?.key??Object.keys(layout.parts).find(k=>!layout.parts[k].hidden&&['uno','unoWifi','nano','mega'].includes(kindOf(k)));
      if(key)driven&=~(masks.get(key)??0);
    }
  }
  // Resolve switched contacts and voltage-dependent supplies without advancing time
  // between iterations. A disconnected or unpowered converter starts high impedance.
  // A chain may propagate through every gate before reaching its final output.
  const iterationLimit=Object.entries(layout.parts).reduce((limit,[key,p])=>{
    const kind=kindOf(key);
    return !p.hidden&&isLogic(kind)?limit+logicChips[kind].gates.length:limit;
  },10);
  let controls:Controls={};
  let memory=charge;
  // Keep trips latched across the zero-time feedback passes of this solve only.
  const tripsBySource=new Map<string,string>();
  for(let pass=0;;pass++) {
    const next:Controls={};
    const result=solvePass(layout,outputs,driven,failed,frames,pressed,distances,charge,dt,memory,controls,next,tripsBySource,pass>=iterationLimit,i2c,avr,boards,pwm);
    if(result.solverFault)return result.finish();
    if(Object.keys(next).every(k=>next[k]===(controls[k]??0))){
      if(!result.logicICs.some(r=>r.changed)&&!result.steppers.some(r=>r.changed))return result.finish();
      // Commit all simultaneous clock edges together before propagating
      // changes, without advancing heat, battery discharge or capacitors.
      memory=result.charges;
    }
    controls=next;
  }
}

function solvePass(layout:Layout,outputs:number,driven:number,failed:ReadonlySet<string>,frames:LcdFrames,
  pressed:ReadonlySet<string>,distances:Readonly<Record<string,number|null>>,charge:Charge,dt:number,
  memory:Charge,controls:Controls,next:Controls,tripsBySource:Map<string,string>,unstable:boolean,i2c?:EspI2c,avr?:AvrTarget,boards?:readonly BoardDrive[],pwm?:Record<number,number>) {
  // Ideal wires and voltage sources constrain voltage differences. Floating
  // boards retain separate references until a wire joins them.
  const parent=new Map<string,{id:string;v:number}>();
  function root(id:string):{id:string;v:number} {
    const link=parent.get(id);
    if(!link) return {id,v:0};
    if(!parent.has(link.id))return link;
    const p=root(link.id);
    const r={id:p.id,v:link.v+p.v};
    parent.set(id,r);
    return r;
  }
  let fault=unstable?'Unstable circuit feedback':'';
  const supplies:{owner:string;a:string;b:string;v:number}[]=[];
  function join(a:string,b:string,difference=0) {
    const x=root(a),y=root(b);
    const delta=difference-x.v+y.v;
    if(x.id!==y.id) parent.set(x.id,{id:y.id,v:delta});
    else if(Math.abs(delta)>1e-7)return false;
    return true;
  }
  const audio=new Map<string,AudioLoad>();
  const contacts=new Set<string>();
  const closedKeys=new Set<string>();
  const env=layout.physics;
  const ambient=env?.room?.temperature??25;
  const protectedBoards:ReturnType<typeof boardProtection>[]=[];
  const clock=charge['$time']??0;
  const sources:string[]=[];
  const links=new Map<string,Set<string>>();
  function link(a:string,b:string) {
    if(!links.has(a)) links.set(a,new Set());
    links.get(a)!.add(b);
  }
  function connect(a:string,b:string) {
    const x=net(a),y=net(b);
    join(x,y);
    link(x,y);
    link(y,x);
  }
  const branches:Branch[]=[];
const modules:{key:string;kind:SensorKind;terminal:(n:string)=>string}[]=[];
  const devices3:{key:string;spec:TransistorSpec}[]=[];
  const packages:{key:string;kind:LogicKind;terminal:(n:number)=>string}[]=[];
  const stepDrivers:string[]=[];
  const pots:{key:string;w:string;percent:number}[]=[];
  const target=avr?.key??(i2c||boards?undefined:Object.keys(layout.parts).find(k=>!layout.parts[k].hidden && ['uno','unoWifi','nano','mega'].includes(kindOf(k))));
  const controllers:string[]=[];
  const espBoards:ReturnType<typeof stampEsp>[]=[];
  const unoBoards:{key:string;gnd:string;rail:string;p:Layout['parts'][string]}[]=[];
  const terminals=boards?.map(signals);
  const frequencies=new Map<string,number>();
  const channelDuties=new Map<string,number>();
  for(const [channel,value] of Object.entries(pwm??{})){
    const index=Math.floor(Number(channel)/channelStride),n=Number(channel)%channelStride;
    const drive=boards?.[index];
    if(drive&&terminals){for(const c of terminals[index].contacts)if(c.n===n){channelDuties.set(c.id,value);frequencies.set(c.id,drive.tones?.[n]?.hz??(drive.esp?1000:n===5||n===6?980:490));}}
    else if(!boards){
      if(i2c)for(const p of headerPins(kindOf(i2c.key) as Parameters<typeof headerPins>[0]))
        if(p.gpio===n&&index===0)channelDuties.set(pin(i2c.key,p.id),value);
      for(const [key,p] of Object.entries(layout.parts))if(!p.hidden&&['uno','unoWifi','mega'].includes(kindOf(key)))channelDuties.set(pin(key,avrName(key,n)),value);
    }
  }
  const averaged=channelDuties.size?filteredPwm(layout,channelDuties):new Map<string,number>();
  const servoLoad=(key:string)=>Math.min(100,(layout.parts[key].loadPercent??0)+100*(charge[key+':torque']??0)/.18);
  const groundPins=['GND','GND 1','GND 2'];
  for(const [key,part] of Object.entries(layout.parts)) {
    if(part.hidden) continue;
    const kind=kindOf(key);
    const p=charge[key+':trip']?{...part,usb:false}:part;
    const drive=boards?.find(b=>b.key===key);
    const selected=boards?!!drive:key===target;
    const mask=drive?.driven??driven,high=drive?.outputs??outputs;
    if(key===target && (kind==='unoWifi'||kind==='uno'||kind==='mega'||kind==='nano')) controllers.push(key);
    if(kind==='encoderDisc'&&part.pickup&&part.deck){
      const {board}=part.pickup;
      if(layout.parts[board]&&!layout.parts[board].hidden){
        branches.push({key:key+':pickup',kind:'resistor',a:avrPin(board,'5V'),b:avrPin(board,'GND 1'),ohms:500,knee:0});
      }
    }
    if(kind==='unoWifi'||kind==='uno'||kind==='mega') {
      const gnd=pin(key,'GND');
      connect(pin(key,'SDA'),pin(key,kind==='mega'?'D20':'A4'));
      connect(pin(key,'SCL'),pin(key,kind==='mega'?'D21':'A5'));
      if(kind==='unoWifi'){
        for(const [alias,id] of Object.entries({'MISO':'D12','SCK':'D13','MOSI':'D11','GND':'GND','5V':'5V','RESET':'RESET'}))
          connect(pin(key,'ICSP '+alias),pin(key,id));
      }
      if(kind==='mega'){
        for(const [alias,id] of Object.entries({'GND 3':'GND','GND 4':'GND','5V 1':'5V','5V 2':'5V',
          'ICSP MISO':'D50','ICSP SCK':'D52','ICSP MOSI':'D51','ICSP GND':'GND','ICSP 5V':'5V','ICSP RESET':'RESET'}))
          connect(pin(key,alias),pin(key,id));
      }
      connect(pin(key,'IOREF'),pin(key,'5V'));
      branches.push({key:key+':resetPull',kind:'resistor',a:pin(key,'RESET'),b:pin(key,'5V'),ohms:10000,knee:0});
      function supply(id:string,v:number) {
        const name=pin(key,id);
        supplies.push({owner:key,a:name,b:gnd,v});
        if(v>0) sources.push(name);
      }
      for(const ground of groundPins.slice(1)) connect(pin(key,ground),gnd);
      unoBoards.push({key,gnd,rail:pin(key,'5V'),p});
      if(p.usb!==false||controls[key+':reg']&&!charge[key+':hot'])supply('5V',5);
      if((p.usb!==false||controls[key])&&!charge[key+':hot'])supply('3V3',3.3);
      branches.push({key:key+':cpu',a:pin(key,'5V'),b:gnd,kind:'load',ohms:250,knee:0});
      if(p.usb===false)branches.push({key:key+':vin',a:pin(key,'VIN'),b:gnd,
        kind:'load',ohms:1/(.0001+(controls[key+':vinLoad']??0)),knee:0});
      if(selected&&controls[key]) {
        for(let i=0;i<avrWidth(key);i++){
          const id=avrName(key,i);
          const mode=outputMode(i,mask,high,drive?.extended);
          if(mode){
            const pad=pin(key,id),duty=averaged.get(pad);
            branches.push({key:key+':io'+i,a:pad,b:duty!==undefined||mode==='high'?pin(key,'5V'):gnd,
              kind:'resistor',ohms:25,knee:duty!==undefined?(duty-1)*5:0});
            if(mode==='high')sources.push(pad);
          }
          else if(i>=32?drive?.extended?.[i-32]===3:((drive?.pullups??avr?.pullups??0)&(1<<i)))branches.push({a:pin(key,id),b:pin(key,'5V'),kind:'resistor',key:key+':pull'+i,ohms:30000,knee:0});
        }
      }
    } else if(isCarrier(kind)) {
      let state=p;
      if(kind==='espCam'){
        const base=Object.entries(layout.parts).find(([id,t])=>t.host===key&&!t.hidden&&kindOf(id)==='camMb')?.[0];
        state={...p,usb:!!base&&p.usb!==false};
        if(base&&['Boot','Reset'].some(name=>pressed.has(base+':'+name))){
          pressed=new Set([...pressed,...['Boot','Reset'].filter(name=>pressed.has(base+':'+name)).map(name=>key+':'+name)]);
        }
      }
      if(kind==='nano' && selected && (drive||avr?.firmware||driven)) {
        const gpio:Record<string,GpioMode>={};
        for(const {gpio:n,id} of headerPins(kind)) {
          if(n===undefined || n>=20) continue;
          if(mask&(1<<n)) {
            gpio[n]=high&(1<<n)?'high':'low';
            if(gpio[n]==='high') sources.push(pin(key,id));
          } else if((drive?.pullups??avr?.pullups??0)&(1<<n)) gpio[n]='up';
        }
        state={...p,gpio};
      }
      espBoards.push(stampEsp(key,kind,state,pressed,controls,connect,(a,b,v)=>{
        supplies.push({owner:key,a,b,v});
        sources.push(a);
      },element=>branches.push(element),averaged,!!charge[key+':hot']));
    } else if(isStrip(kind)){
      p.holes?.forEach((hole,i)=>connect(pin(key,stripPin(kind,i)),net(hole)));
    } else if(isSensor(kind)) {
      const s=sensors[kind],terminal=(n:string)=>net(p.holes?.[s.pins.indexOf(n)]??pin(key,s.id+' '+n));
      modules.push({key,kind,terminal});
      if(failed.has(key))continue;
      if(kind==='loadCell'){
        // Four active gauges. At full load the differential output is
        // 1 mV/V. Solving all four arms preserves polarity and loading.
        const [grams,kg]=cellValues(layout,key);
        const strain=.001*Math.min(grams,kg*1200)/(kg*1000);
        for(const sign of [1,-1]){
          const mid=terminal(sign>0?'S+':'S-');
          branches.push({key:key+':top'+sign,a:terminal('E+'),b:mid,kind:'resistor',ohms:1000*(1-sign*strain),knee:0});
          branches.push({key:key+':bottom'+sign,a:mid,b:terminal('E-'),kind:'resistor',ohms:1000*(1+sign*strain),knee:0});
        }
        continue;
      }
      const a=terminal('VCC'),b=terminal('GND');
      if(kind==='hxAmp')connect(terminal('E-'),b);
      branches.push({key,a,b,kind:'load',knee:0,ohms:5000/s.ma});
      const supply=controls[key+':supply'];
      if(!supply)continue;
      if(kind==='hxAmp'){
        // Onboard analog regulator. Its excitation current comes from VCC.
        branches.push({key:key+':excite',a,b:terminal('E+'),kind:'load',ohms:1,knee:Math.max(.16,supply-4.3)});
        branches.push({key:key+':idle',a,b:terminal('DT'),kind:'resistor',ohms:10000,knee:0});
        for(const pad of ['A+','A-','B+','B-'])
          branches.push({key:key+':bias'+pad,a:terminal(pad),b,kind:'load',ohms:1e8,knee:0});
        continue;
      }
      const {signals}=sensorOutput(kind,soilInput(p,layout.parts),supply,charge[key+':hold']>0,env?.room);
      for(const [name,v] of Object.entries(signals)){
        const high=v===supply;
        branches.push({key:key+':sensor:'+name,a:terminal(name),b:high?a:b,kind:'resistor',
          knee:high?0:v,ohms:outputOhms(name,v)});
      }
    } else if(isTransistor(kind)) {
      if(failed.has(key))continue;
      const spec=transistorTypes[kind],fet=spec.type==='MOSFET',pnp=spec.type==='PNP';
      const terminal=(name:string)=>net(p.holes?.[spec.pins.findIndex(n=>n===name)]??pin(key,spec.name+' '+name));
      const ctrl=terminal(fet?'G':'B'),e=terminal(fet?'S':'E'),c=terminal(fet?'D':'C');
      devices3.push({key,spec});
      branches.push({key:key+':input',kind:fet?'load':'diode',a:pnp?e:ctrl,b:pnp?ctrl:e,
        ohms:fet?1e8:spec.rb,knee:fet?0:spec.vbe});
      branches.push({key:key+':channel',kind:'diode',a:pnp?e:c,b:pnp?c:e,ohms:spec.ohms,knee:fet?0:spec.sat});
      if(fet)branches.push({key:key+':body',kind:'diode',a:e,b:c,ohms:spec.amps>1?.05:1.5,knee:.68});
    } else if(isPowerPart(kind)) {
      if(failed.has(key)&&(kind==='capacitor'||kind==='diode'||isHolder(kind)))continue;
      const motorFailed=(kind==='ttMotor'||kind==='conveyor')&&failed.has(key);
      stampPart(key,kind,layout,controls,motorFailed?{...charge,[key+':burned']:1}:charge,dt,connect,(a,b,v)=>{
        supplies.push({owner:key,a,b,v});
        sources.push(a);
      },element=>branches.push(element));
    } else if(kind==='trimmer') {
      const [a,w,b]=(p.holes??trimmerPins.map(id=>pin(key,id))).map(net);
      const percent=p.wiper??50;
      pots.push({key,w,percent});
      // The wiper splits one linear 10 kΩ track. At a stop it touches an end directly.
      for(const [i,end] of [a,b].entries()) {
        const ohms=100*(i===0?percent:100-percent);
        if(ohms===0) connect(w,end);
        else branches.push({key:key+':'+i,kind:'resistor',a:end,b:w,ohms,knee:0});
      }
    } else if(kind==='keypad') {
      // Physical contacts, no diodes. The sketch drives the scan lines.
      for(const {glyph,row,column} of keypadContacts) {
        if(!pressed.has(key+':'+glyph))continue;
        const a=pin(key,keypadSocket(row));
        connect(a,pin(key,keypadSocket(column)));
        closedKeys.add(a);
      }
    } else if(kind==='button') {
      const [a1,a2,b1,b2]=p.holes??['A1','A2','B1','B2'].map(name=>pin(key,'SW '+name));
      if(env?.bounce)for(const id of [a1,a2,b1,b2])contacts.add(net(id));
      connect(a1,a2);
      connect(b1,b2);
      if(pressed.has(key)) connect(a1,b1);
    } else if(kind==='stepStick'){
      const terminal=(name:string)=>pin(key,a4988Id(name));
      stepDrivers.push(key);
      if(p.holes)a4988Rows.flat().forEach((name,i)=>connect(terminal(name),p.holes![i]));
      connect(terminal('GND'),terminal('GND2'));
      branches.push({key:key+':logicLoad',a:terminal('VDD'),b:terminal('GND'),kind:'load',ohms:1000,knee:0});
      for(const [name,ohms] of [['MS1',100000],['MS2',50000],['MS3',100000]] as const)
        branches.push({key:key+':'+name,a:terminal(name),b:terminal('GND'),kind:'load',ohms,knee:0});
      branches.push({key:key+':sleepPull',a:terminal('SLEEP'),b:terminal('VDD'),kind:'load',ohms:100000,knee:0});
      const phase=(controls[key+':bridge']??0)-1;
      if(phase>=0){
        const [a,b]=phaseCurrents(phase);
        for(const [name,sign] of [['1A',a],['1B',-a],['2A',b],['2B',-b]] as const){
          if(Math.abs(sign)<.001)continue;
          branches.push({key:key+':bridge:'+name,a:terminal(name),b:terminal(sign>0?'VMOT':'GND2'),
            kind:'resistor',ohms:.32,knee:0,
            ...(sign>0?{limit:(memory[key+':vdd']??5)*(p.wiper??16)/80*Math.abs(sign)}:{})});
        }
      }
    } else if(isLogic(kind)){
      const terminal=(n:number)=>pin(key,logicId(kind,n));
      packages.push({key,kind,terminal});
      const chip=logicChips[kind];
      if(p.holes)chip.leads.forEach((n,i)=>connect(terminal(n),p.holes![i]));
      // Quiescent load and a finite output impedance. An undriven output
      // contributes no branch, so a pull-up or another driver sets its level.
      branches.push({key,a:terminal(chip.supply),b:terminal(chip.ground),kind:'load',ohms:1e6,knee:0});
      for(const {out} of chip.gates){
        const id=key+':out'+out,drive=controls[id];
        // The CD4049 has a stronger sinking stage than a standard CD4000 gate.
        const ohms=chip.cd?(chip.converter&&drive===1?65:300):40;
        if(drive)branches.push({key:id,a:terminal(out),b:terminal(drive===2?chip.supply:chip.ground),kind:'resistor',ohms,knee:0});
      }
    } else if(kind==='dfPlayer'){
      if(p.holes)dfPins.flat().forEach((name,i)=>connect(pin(key,'DF '+name),net(p.holes![i])));
      connect(pin(key,'DF GND'),pin(key,'DF GND2'));
      // Active-low BUSY is a driven logic pin even during silent audio passages.
      if(controls[key+':powered']){
        const playing=controls[key+':playing'];
        const sample=boards?.find(b=>b.audioLoad?.[key])?.audioLoad?.[key];
        for(const input of ['ADKEY1','ADKEY2','IO1','IO2']){
          branches.push({key:key+':'+input,kind:'resistor',a:pin(key,'DF '+input),b:pin(key,'DF GND'),ohms:22000,knee:3.3});
        }
        if(!sample?.dacDisabled)for(const channel of ['L','R'] as const){
          // Sampled line outputs, biased at midrail. They are not SPK drivers.
          branches.push({key:key+':dac'+channel,kind:'resistor',a:pin(key,'DF DAC_'+channel),
            b:pin(key,'DF GND'),ohms:1000,knee:1.65+(sample?.dac?.[channel]??0)});
        }
        branches.push({key:key+':busy',kind:'resistor',a:pin(key,'DF BUSY'),b:pin(key,'DF GND'),ohms:50,knee:playing?0:3.3});
      }
      const conductance=1/250; // 20 mA decoder idle current at 5 V
      branches.push({key,kind,a:pin(key,'DF VCC'),b:pin(key,'DF GND'),knee:0,ohms:1/conductance});
    } else if(kind==='sdModule') {
      if(p.holes)sdPins.forEach((name,i)=>connect(pin(key,'SD '+name),net(p.holes![i])));
      // Resistive approximation of idle supply current, including the regulator.
      const inserted=Object.values(layout.parts).some(p=>p.reader===key);
      branches.push({key,kind,a:pin(key,'SD VCC'),b:pin(key,'SD GND'),knee:0,ohms:inserted?500:1000});
    } else if(kind==='speaker'||kind==='activeBuzzer'||kind==='passiveBuzzer') {
      const [a,b]=(p.holes??buzzerPins(key)).map(net);
      // Nominal active load at 5 V and winding resistance of the passive part.
      branches.push({key,a,b,kind,knee:0,ohms:kind==='speaker'?coilResistance(p.speakerOhms??8,charge[key+':temp']??25):kind==='activeBuzzer'?5000/30:40});
    } else if(kind==='rgb') {
      const [r,gnd,g,b]=p.holes??['R','GND','G','B'].map(name=>pin(key,'RGB '+name));
      for(const [index,channel] of rgbChannels.entries()) {
        const color=(['red','green','blue'] as const)[index];
        branches.push({key:key+':'+channel,a:net([r,g,b][index]),b:net(gnd),kind:'led',part:key,channel,
          knee:ledProfile(color).knee,ohms:ledLimits.dynamicOhms});
      }
    } else if(kind==='sonar') {
      branches.push({key,a:net(p.holes?.[0]??pin(key,'SONAR VCC')),b:net(p.holes?.[3]??pin(key,'SONAR GND')),kind,knee:0,ohms:333});
    } else if(kind==='servo') {
      const active=charge[key+':signal'];
      const motor=motorModel(charge[key+':supply']??5,active?(charge[key+':contact']?100:servoLoad(key)):0,!!active&&!!charge[key+':moving'],charge[key+':temp']);
      branches.push({key,a:pin(key,'SERVO VCC'),b:pin(key,'SERVO GND'),kind,knee:0,ohms:motor.ohms});
    } else if(kind==='pcaPwm'){
      const at=(name:string)=>pin(key,'PCA '+name);
      for(const name of pcaPort)connect(at(name),at('R-'+name));
      connect(at('EXT+'),at('V+'));connect(at('EXT-'),at('GND'));
      branches.push({key,a:at('VCC'),b:at('GND'),kind:'lcd',knee:0,ohms:900});
      branches.push({key:key+':oe',a:at('OE'),b:at('GND'),kind:'load',knee:0,ohms:10000});
      const frame=frames[key]?.pca;
      for(let n=0;n<16;n++){
        connect(at('GND'),at('GND'+n));connect(at('V+'),at('V+'+n));
        if(controls[key]&&frame){
          const duty=frame.widths[n]/frame.period;
          branches.push({key:key+':pwm'+n,a:at('PWM'+n),b:at(duty?'VCC':'GND'),kind:'load',
            knee:duty?(duty-1)*controls[key+':rail']:0,ohms:240});
        }
      }
    } else if(kind==='tft'){
      const at=(name:string)=>pin(key,'TFT '+name);
      p.holes?.forEach((hole,i)=>connect(at(tftPins[i]),net(hole)));
      branches.push({key,a:at('VCC'),b:at('GND'),kind:'lcd',knee:0,ohms:430});
      branches.push({key:key+':bl',a:at('BL'),b:at('GND'),kind:'diode',knee:2.65,ohms:68});
    } else if(isOled(kind)) {
      const terminal=(name:string)=>pin(key,oledId(kind,name));
      if(p.holes)oledPins[kind].forEach((name,i)=>connect(terminal(name),net(p.holes![i])));
      const image=frames[key]?.oled;
      // Approximate regulator and emissive load at nominal module voltage.
      const ma=1.2+(image?32*image.lit/8192*(.08+.92*image.contrast/255):0);
      branches.push({key,a:terminal('VCC'),b:terminal('GND'),kind:'lcd',knee:0,ohms:5000/ma});
    } else if(kind==='lcd') {
      // Approximate combined logic and backlight loads, 2 / 20 mA at 5 V.
      branches.push({key,a:pin(key,'LCD VCC'),b:pin(key,'LCD GND'),kind:'lcd',knee:0,
        ohms:frames[key]?.backlight===false?2500:250});
    } else if(kind==='led'||kind==='resistor') {
      const led=kind==='led';
      const [a,b]=(p.holes??(led?['LED +','LED −']:['R1 A','R1 B']).map(id=>pin(key,id))).map(net);
      branches.push({key,a,b,kind,knee:led?ledProfile(p.ledColor).knee:0,
        ohms:led?ledLimits.dynamicOhms:p.resistance??defaultOhms});
    }
  }
  solderLinks(layout,connect);
  const ideal=env?.losses?new Map([...links].map(([id,set])=>[id,new Set(set)])):links;
  const resistance=env?.losses?routedOhms(layout,charge):undefined;
  for(const [i,w] of layout.wires.entries()){
    const a=net(w.a),b=net(w.b);
    if(!resistance||a===b){connect(a,b);continue;}
    link(a,b);link(b,a);
    branches.push({key:'$wire'+i,a,b,kind:'load',ohms:resistance[i],knee:0});
  }
  // Collapse copper first. A shorted supply must not collapse an unrelated
  // 5 V rail, even when the boards share a ground. On a conflict, trace
  // only the contradictory voltage loop and retry without its sources.
  const constraints=supplies.map(s=>({...s,x:root(net(s.a)).id,y:root(net(s.b)).id}));
  for(;;){
    const accepted:typeof constraints=[];
    const conflict=constraints.find(s=>{
      if(tripsBySource.has(s.owner))return false;
      if(!join(s.x,s.y,s.v))return true;
      accepted.push(s);
      return false;
    });
    if(!conflict)break;
    const {x,y,a,b,owner}=conflict;
    const reason='Short circuit · '+a+' / '+b;
    tripsBySource.set(owner,reason);
    const path=new Map<string,{from:string;owner:string}>();
    const queue=new Set([x]);
    for(const from of queue){
      if(queue.has(y))break;
      for(const edge of accepted){
        const to=edge.x===from?edge.y:edge.y===from?edge.x:undefined;
        if(to===undefined||queue.has(to))continue;
        queue.add(to);
        path.set(to,{from,owner:edge.owner});
      }
    }
    for(let at=y;at!==x;){
      const edge=path.get(at)!;
      tripsBySource.set(edge.owner,reason);
      at=edge.from;
    }
    // The only nodes modified during the trial were original wire roots.
    for(const s of constraints){parent.delete(s.x);parent.delete(s.y);}
  }
  if(env?.variation)for(const b of branches){
    if(b.kind==='resistor'&&layout.parts[b.key]&&kindOf(b.key)==='resistor')b.ohms*=1+.05*spread(b.key);
    if(b.kind==='led')b.knee+=.045*spread(b.key);
  }
  // Disconnect failed parts before building the conductance matrix and
  // tracing UART/SPI paths. LEDs and motors have separate failure models.
  for(let i=branches.length-1;i>=0;i--){
    const b=branches[i];
    if(b.kind==='cell'&&trace(b.a,false).has(b.b)){
      tripsBySource.set(b.key,'Short circuit · '+b.key);
      branches.splice(i,1);
    }else if(failed.has(b.key)&&['resistor','speaker','dfPlayer','diode','servo'].includes(b.kind))branches.splice(i,1);
    else if(b.key.includes(':out')&&failed.has(b.key.split(':')[0]))branches.splice(i,1);
  }
  for(const b of branches)if(b.kind==='dfPlayer'){
    const signal=boards?.find(board=>board.audioLoad?.[b.key])?.audioLoad?.[b.key];
    if(!signal?.rms)continue;
    const a=trace(pin(b.key,'DF SPK1'),false),z=trace(pin(b.key,'DF SPK2'),false);
    if(a.has(pin(b.key,'DF SPK2'))||a.has(b.b)||z.has(b.b)||a.has(b.a)||z.has(b.a))continue;
    const load=branches.filter(c=>c.kind==='speaker'&&(a.has(c.a)&&z.has(c.b)||z.has(c.a)&&a.has(c.b)));
    if(load.length!==1)continue;
    const delivered=bridgeLoad(signal,charge[b.key+':temp']??25);
    audio.set(b.key,delivered);
    // Supply conductance reflected through an estimated 80% efficient bridge.
    b.ohms=1/(1/b.ohms+delivered.watts/.8);
  }
  const nodes=new Map<string,number>();
  function node(id:string) {
    const r=root(id);
    if(!nodes.has(r.id)) nodes.set(r.id,nodes.size);
    return {index:nodes.get(r.id)!,v:r.v};
  }
  const components=branches.map(b=>({...b,x:node(b.a),y:node(b.b)}));
  const switches=devices3.map(({key,spec})=>{
    const index=components.findIndex(c=>c.key===key+':input');
    return {key,spec,input:components[index],out:components[index+1],
      body:spec.type==='MOSFET'?components[index+2]:undefined};
  });
  const channels=new Map(switches.map(s=>[s.out,s]));
  const regions=new Map<typeof components[number],Region>();

  const n=nodes.size;
  let volts=new Float64Array(n);
  const drop=(c:typeof components[number])=>volts[c.x.index]-volts[c.y.index]+c.x.v-c.y.v;
  const active=new Set<string>();
  const limited=new Set<string>();
  // Nodal conductance matrix. Tiny reference conductance stabilizes islands.
  for(let iteration=0;!fault;iteration++) {
    const m=Array.from({length:n},(_,i)=>{const row=new Float64Array(n+1);row[i]=1e-11;return row;});
    for(const c of components) {
      if((c.kind==='led'||c.kind==='diode') && !active.has(c.key)) continue;
      const i=c.x.index,j=c.y.index;
      if(i===j) continue;
      const region=regions.get(c);
      if(region){
        const {input}=channels.get(c)!;
        const {g,gm,offset}=region,k=input.x.index,l=input.y.index;
        const rhs=-offset-g*(c.x.v-c.y.v)-gm*(input.x.v-input.y.v);
        m[i][i]+=g;m[i][j]-=g;m[j][i]-=g;m[j][j]+=g;
        m[i][k]+=gm;m[i][l]-=gm;m[j][k]-=gm;m[j][l]+=gm;
        m[i][n]+=rhs;m[j][n]-=rhs;
        continue;
      }
      if(c.limit!==undefined&&limited.has(c.key)){
        m[i][n]+=c.limit;m[j][n]-=c.limit;
        continue;
      }
      const g=1/c.ohms;
      const rhs=g*(c.knee-c.x.v+c.y.v);
      m[i][i]+=g;m[j][j]+=g;m[i][j]-=g;m[j][i]-=g;
      m[i][n]+=rhs;m[j][n]-=rhs;
    }
    // Controlled sources can break symmetry. Pivot for nonlinear circuits.
    for(let i=0;i<n;i++){
      if(regions.size){
        let pivot=i;
        for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[pivot][i]))pivot=j;
        if(pivot!==i)[m[pivot],m[i]]=[m[i],m[pivot]];
        if(Math.abs(m[i][i])<1e-16){fault='Unstable transistor bias';break;}
      }
      for(let j=i+1;j<n;j++)if(m[j][i]){
        const factor=m[j][i]/m[i][i];
        for(let k=i;k<=n;k++)m[j][k]-=factor*m[i][k];
      }
    }
    if(fault)break;
    for(let i=n-1;i>=0;i--) {
      let value=m[i][n];
      for(let j=i+1;j<n;j++) value-=m[i][j]*volts[j];
      volts[i]=value/m[i][i];
    }
    let changed=false;
    for(const c of components) {
      if(c.limit!==undefined){
        const demand=-drop(c)/c.ohms;
        if(demand>c.limit+1e-7&&!limited.has(c.key)){limited.add(c.key);changed=true;}
        else if(demand<c.limit-1e-7&&limited.delete(c.key))changed=true;
      }
      if((c.kind!=='led' && c.kind!=='diode') || failed.has(c.key)||channels.has(c)) continue;
      const v=drop(c);
      if(v>c.knee+1e-7 && !active.has(c.key)) {active.add(c.key);changed=true;}
      if(v<c.knee-1e-7 && active.delete(c.key)) changed=true;
    }
    for(const {key,spec,input,out} of switches){
      const old=regions.get(out);
      const next=channel(spec,layout.parts[key],drop(input),drop(out),old);
      if(!next){
        if(active.delete(out.key))changed=true;
        regions.delete(out);
        continue;
      }
      if(spec.type!=='MOSFET'&&!active.has(input.key)){
        // A saturated trial can put the emitter above the base. Re-evaluate
        // with finite gain before declaring the base junction off.
        if(old?.state!=='Saturated'){
          if(active.delete(out.key))changed=true;
          regions.delete(out);
          continue;
        }
        active.add(input.key);
      }
      if(!old||old.state!==next.state||Math.abs(old.g-next.g)>1e-7||
        Math.abs(old.gm-next.gm)>1e-7||Math.abs(old.offset-next.offset)>1e-8)changed=true;
      active.add(out.key);
      regions.set(out,next);
    }
    if(!changed) break;
    if(iteration>2*components.length+(switches.length?28:4)) fault='Unable to solve this circuit';
  }
  // Sparse per-pass adjacency. Rebuild after diode state and failed branches
  // settle. Hard-wire traces are also used earlier for source short checks.
  const paths=new Map<string,Branch[]>(),series:Branch[]=[];
  for(const b of branches){
    const diode=b.kind==='diode'&&active.has(b.key);
    if(b.kind!=='resistor'&&b.kind!=='capacitor'&&!diode)continue;
    if(diode||kindOf(b.key)==='resistor')series.push(b);
    for(const id of [b.a,b.b]){
      const existing=paths.get(id);
      if(existing)existing.push(b);else paths.set(id,[b]);
    }
  }
  function trace(a:string,throughResistors:boolean,localDriver?:string) {
    const group=new Set([a]);
    for(const from of group) {
      for(const to of links.get(from)??[]) group.add(to);
      if(throughResistors) for(const b of paths.get(from)??[]) {
        // The AVR worker resolves its own drivers and internal pull-ups on
        // each instruction. A frame snapshot would freeze a scanned column.
        if(localDriver && (b.key.startsWith(localDriver+':io') || b.key.startsWith(localDriver+':pull')))continue;
        if(b.a===from) group.add(b.b);
        if(b.b===from) group.add(b.a);
      }
    }
    // Trace only conductive wiring, never through a voltage source.
    return group;
  }
  const ripple=new Map<string,{offset:number;pp:number;hz:number;tau:number;duty:number;supply:number;negative:string}>();
  for(const [pad,duty] of averaged){
    const input=trace(pad,false);
    for(const r of components)if(r.kind==='resistor'&&layout.parts[r.key]&&(input.has(r.a)||input.has(r.b))){
      const output=trace(input.has(r.a)?r.b:r.a,false);
      const cap=components.find(c=>c.kind==='capacitor'&&output.has(c.a));
      if(!cap)continue;
      const supply=espBoards.some(b=>b.kind!=='nano'&&b.pins.some(p=>p.id===pad))?3.3:5;
      const hz=frequencies.get(pad)??490,tau=(r.ohms+25)*(layout.parts[cap.key].uf??1)*1e-6;
      const wave={...pwmRipple(supply,duty,hz,tau,clock),hz,tau,duty,supply,negative:cap.b};
      for(const id of output)ripple.set(id,wave);
    }
  }
  const activeEsp=i2c?espBoards.find(b=>b.key===i2c.key):undefined;
  // Follow series components to the driving pin, never through an MCU's
  // output impedance or across the shared supply to unrelated channels.
  const supplyNets=new Set([...espBoards.flatMap(b=>[b.rail,b.ground,b.vin]),
    ...(terminals?.filter(b=>!b.esp).map(b=>b.key)??controllers).flatMap(k=>[...groundPins,'5V','3V3'].map(name=>avrPin(k,name)))].map(net));
  for(const rail of [...supplyNets])for(const node of trace(rail,false))supplyNets.add(node);
  function signalPath(id:string) {
    const path=trace(id,false);
    for(const from of path) {
      if(supplyNets.has(from))continue;
      for(const part of series) {
        const other=part.a===from?part.b:part.b===from?part.a:undefined;
        if(other && !path.has(other))for(const name of trace(other,false))path.add(name);
      }
    }
    return path;
  }
  const enabled=terminals&&!fault?terminals.filter(b=>controls[b.key]):[];
  const physical=(id:string)=>trace(id,false);
  const passive=branches.filter(b=>b.kind==='resistor'&&kindOf(b.key)==='resistor');
  const pads=terminals?.flatMap(b=>b.contacts);
  // The stabilizing conductance gives unrelated floating islands arbitrary
  // offsets. Only indicate reverse bias across a real electrical path.
  const island=Array.from({length:n},(_,i)=>i);
  function representative(i:number){
    while(island[i]!==i){island[i]=island[island[i]];i=island[i];}
    return i;
  }
  for(const c of components){
    if((c.kind==='led'||c.kind==='diode')&&!active.has(c.key))continue;
    island[representative(c.x.index)]=representative(c.y.index);
  }
  const readings:Reading[]=[];
  for(const c of components) {
    if(c.kind!=='led') continue;
    const v=fault||representative(c.x.index)!==representative(c.y.index)?0:drop(c);
    const ma=active.has(c.key)&&!fault?Math.max(0,1000*(v-c.knee)/c.ohms):0;
    const burned=failed.has(c.key)||ma>ledLimits.maxMA+1e-5||v < -ledLimits.reverseVolts;
    const feed=signalPath(c.a);
    readings.push({key:c.key,part:c.part,channel:c.channel,volts:v,ma:burned?0:ma,source:pads?.find(p=>p.mode==='high'&&feed.has(p.id))?.id??activeEsp?.pins.find(p=>p.gpio!==undefined && feed.has(p.id) && layout.parts[activeEsp.key].gpio?.[p.gpio]==='high')?.id ?? sources.find(id=>feed.has(id)),
      state:burned?'Burned out':fault?'Off':trace(c.a,false).has(c.b)?'Bypassed':ma>.001?'On':v<-.01?'Reversed':'Off'});
  }
  const nano=espBoards.find(b=>b.key===target && b.kind==='nano');
  const reset=(!!nano&&!controls[nano.key])||(!!target&&['uno','unoWifi','mega'].includes(kindOf(target))&&!controls[target]);
  const expanders=components.filter(c=>c.kind==='lcd'&&kindOf(c.key)==='pcaPwm');
  for(const c of expanders){
    const v=drop(c);
    next[c.key]=Number(!fault&&v>=2.3&&v<=5.5&&potential(pin(c.key,'PCA OE'))-potential(c.b)<v*.3);
    next[c.key+':rail']=Math.round(v*100)/100;
  }
  const servos=components.filter(c=>c.kind==='servo').map(c=>{
    const key=c.key,v=fault?0:drop(c);
    // Trace actual connections: the solver ties every driven HIGH to the
    // same voltage, but those pins carry different pulse trains.
    const signal=trace(pin(key,'SERVO SIG'),false);
    const outputs:number[]=[];
    const controller=controllers[0];
    const ground=trace(c.b,false);
    const tied=!!(terminals&&[...signal].some(id=>supplyNets.has(id)))||!!(activeEsp && [activeEsp.rail,activeEsp.vin,activeEsp.ground].some(id=>signal.has(id))) || signal.has(c.a) || signal.has(c.b) || controllers.some(id=>
      [...groundPins,'5V','3V3'].some(name=>signal.has(avrPin(id,name))));
    if(terminals){
      for(const b of terminals){
        if(!ground.has(b.ground)||!controls[b.key])continue;
        for(const pad of b.contacts)if(!pad.inputOnly&&signal.has(pad.id))outputs.push(pad.channel);
      }
    }else if(activeEsp && controls[activeEsp.key] && ground.has(activeEsp.ground)) {
      for(const s of activeEsp.pins) if(s.gpio!==undefined && !s.inputOnly && signal.has(s.id)) outputs.push(s.gpio);
    }
    if(!terminals && !reset && controller && groundPins.some(name=>ground.has(avrPin(controller,name)))) {
      for(let i=0;i<avrWidth(controller);i++) if(signal.has(avrPin(controller,avrName(controller,i)))) outputs.push(activeEsp?64+i:i);
    }
    let pulse:number|undefined,source:string|undefined;
    for(const exp of expanders)if(ground.has(exp.b)){
      for(let n=0;n<16;n++){
        const id=pin(exp.key,'PCA PWM'+n);
        if(!signal.has(id))continue;
        if(source)outputs.push(-1);
        source=id;
        const frame=frames[exp.key]?.pca;
        if(next[exp.key]&&frame&&frame.period>=15000&&frame.period<=30000&&frame.widths[n]>=480&&frame.widths[n]<=2520)pulse=frame.widths[n];
      }
    }
    const issue=fault?'Supply fault':v<-.1?'Reversed supply':v<.1?'Check VCC and GND':
      v<4.5?'Low supply':v>6?'Overvoltage':tied?'Signal tied to supply':
      outputs.length+Number(!!source)>1?'Multiple signal sources':source?(pulse===undefined?'Waiting for PCA9685 servo pulses':''):!outputs.length?'Check SIG and common GND':'';
    const motor=motorModel(v,servoLoad(key),!!charge[key+':moving'],charge[key+':temp']);
    return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,speed:motor.speed,stalled:!issue&&!!charge[key+':signal']&&(motor.stalled||!!charge[key+':contact']),issue,source,pulse:issue?undefined:pulse,pin:issue?undefined:outputs[0]};
  });
  const controller=controllers[0];
  const gpio=controller?Array.from({length:avrWidth(controller)},(_,i)=>avrPin(controller,avrName(controller,i))):[];
  const grounds=controller?groundPins.map(name=>avrPin(controller,name)):[];
  const rails=controller?[avrPin(controller,'5V'),avrPin(controller,'3V3')]:[];
  // UART0 uses separate TX and RX nets. Trace wires and breadboard strips,
  // not the ideal voltage sources which can tie unrelated GPIOs together.
  const shared=!!activeEsp && grounds.some(g=>trace(g,false).has(activeEsp.ground));
  function uartRoute(){
    const off={toEsp:false,toAvr:false};
    if(!activeEsp || !controller || fault || reset || !controls[activeEsp.key])return {...off,status:'UART unavailable'};
    if(!shared)return {...off,status:'UART · connect common GND'};
    const espPin=(n:number)=>activeEsp.pins.find(p=>p.gpio===n)!.id;
    const rx=trace(espPin(3),false),tx=trace(espPin(1),false);
    const tied=(group:Set<string>)=>[...group].some(id=>supplyNets.has(id));
    if(rx.has(espPin(1)) || tx.has(gpio[1]) || rx.has(gpio[0]) || tied(rx)||tied(tx))
      return {...off,status:'UART · check crossed TX/RX and shorts'};
    const toAvr=tx.has(gpio[0]) && !(driven&1);
    const source=trace(gpio[1],false);
    const resistors=branches.filter(b=>b.kind==='resistor'&&kindOf(b.key)==='resistor');
    const bridges=(a:Set<string>,b:Set<string>)=>resistors.filter(r=>
      (a.has(r.a)&&b.has(r.b))||(a.has(r.b)&&b.has(r.a)));
    const conductance=(rs:Branch[])=>rs.reduce((total,r)=>total+1/r.ohms,0);
    const upper=conductance(bridges(source,rx));
    const lower=conductance(bridges(rx,trace(activeEsp.ground,false)));
    const high=source.has(espPin(3))?5:upper?5*upper/(upper+lower):0;
    const toEsp=!tied(source)&&high>=2.475 && high<=3.6;
    const status=high>3.6?'UART · ESP RX overvoltage, add divider':high>0&&!toEsp?'UART · check divider':
      toAvr&&toEsp?'UART ↔':toAvr?'UART ESP → AVR':toEsp?'UART AVR → ESP':'UART · no link';
    return {toAvr,toEsp,status};
  }
  const uart=!boards&&activeEsp&&controller?uartRoute():undefined;
  function potential(id:string) {
    const r=root(id);
    return (volts[nodes.get(r.id)??-1]??0)+r.v;
  }
  const charges:Record<string,number>={};
  const steppers=stepDrivers.map(key=>{
    const terminal=(name:string)=>pin(key,a4988Id(name));
    const ground=terminal('GND'),reference=representative(nodes.get(root(ground).id)!);
    const voltage=(name:string)=>{
      const id=terminal(name),index=nodes.get(root(id).id);
      return fault||index===undefined||representative(index)!==reference?null:potential(id)-potential(ground);
    };
    const vdd=voltage('VDD')??0,vmot=voltage('VMOT')??0;
    charges[key+':vdd']=vdd;
    const level=(name:string):boolean|undefined=>{
      const v=voltage(name);
      return v===null?undefined:v>=.7*vdd?true:v<=.3*vdd?false:undefined;
    };
    const powered=!fault&&!failed.has(key)&&vdd>=3&&vdd<=5.5&&vmot>=8&&vmot<=35;
    const reset=level('RESET'),sleep=level('SLEEP'),enabled=powered&&reset===true&&sleep===true&&level('EN')!==true;
    const divisor=microsteps(level('MS1')===true,level('MS2')===true,level('MS3')===true);
    const clock=level('STEP'),dir=level('DIR');
    const old=memory[key+':phase']??8,prior=memory[key+':step']??-1;
    let phase=old;
    // A disabled bridge retains its translator position. Reset and sleep restore home.
    if(!powered||reset===false||sleep===false)phase=8;
    else if(reset&&sleep&&dir!==undefined){
      const step=voltage('STEP');
      const source=step===null?undefined:terminals?.flatMap((b,i)=>b.contacts.map(c=>({...c,board:boards?.[i]})))
        .find(c=>trace(terminal('STEP'),false).has(net(c.id))&&c.board?.rises?.[c.n]!==undefined);
      if(source){
        const count=source.board!.rises![source.n];
        const delta=Math.max(0,count-(memory[key+':edges']??count));
        phase=(old+(dir?1:-1)*delta*16/divisor+64* Math.ceil(delta/4))%64;
        charges[key+':edges']=count;
      }else if(prior===0&&clock===true)phase=(old+(dir?1:-1)*16/divisor+64)%64;
    }
    if(!powered||reset===false||sleep===false)delete charges[key+':edges'];
    charges[key+':phase']=phase;
    charges[key+':step']=clock===undefined?-1:Number(clock);
    next[key+':bridge']=enabled?phase+1:0;
    const vref=vdd*(layout.parts[key].wiper??16)/100;
    return {key,enabled,vdd,vmot,phase,divisor,vref,limit:vref/.8,
      changed:phase!==old,issue:!powered?'Check VDD (3–5.5 V), VMOT (8–35 V) and GND':
        reset!==true?'Connect RESET to HIGH or SLEEP':sleep!==true?'SLEEP is low':level('EN')===true?'Outputs disabled':''};
  });
  const logicICs=packages.map(({key,kind,terminal})=>{
    const chip=logicChips[kind],gnd=terminal(chip.ground);
    const reference=representative(nodes.get(root(gnd).id)!);
    const voltage=(n:number)=>{
      const id=terminal(n),index=nodes.get(root(id).id);
      if(fault||index===undefined||representative(index)!==reference)return null;
      return potential(id)-potential(gnd);
    };
    const volts=voltage(chip.supply)??0;
    const enabled=!fault&&!failed.has(key)&&volts>=chip.min-1e-6&&volts<=chip.max+1e-6;
    const levels:LogicLevel[]=Array(chip.count+1).fill('X');
    const floating:number[]=[],overloaded:number[]=[],overvoltage:number[]=[];
    const sense=(n:number):LogicLevel=>{
      const v=voltage(n);
      if(!enabled||v===null)return 'X';
      const input=chip.inputs.includes(n);
      if(v<-.5||v>(chip.converter&&input?18:volts+.5)){overvoltage.push(n);return 'X';}
      if((chip.schmitt&&input)||(kind==='cd4017be'&&n===14)){
        const id=key+':hyst'+n;
        const level=schmittInput(v,volts,memory[id]);
        if(typeof level==='number')charges[id]=level;
        return level;
      }
      return v<=.3*volts?0:v>=.7*volts?1:'X';
    };
    for(const n of chip.inputs){
      levels[n]=sense(n);
      if(enabled&&levels[n]==='X')floating.push(n);
    }
    const state=chip.sequential&&enabled?clockedLogic(kind,key,levels,memory,charges):undefined;
    const gates=chip.gates.map(({inputs,out})=>{
      const drive=!enabled?'Z':state?state.drive[out]:evaluateGate(kind,inputs.map(n=>levels[n]));
      const id=key+':out'+out;
      next[id]=drive===1?2:drive===0?1:0;
      const ma=Math.abs(current(id));
      if(ma>(chip.cd?10:25))overloaded.push(out);
      const level=sense(out);
      levels[out]=level==='X'&&drive==='Z'&&voltage(out)===null?'Z':level;
      return {inputs,out,drive,ma};
    });
    const issue=fault?'Circuit fault':failed.has(key)?'Damaged IC':volts<-.1?'Supply reversed':
      !enabled?(volts>chip.max?chip.names[chip.supply]+' above '+chip.max+' V':
        'Check '+chip.names[chip.supply]+' ('+chip.supply+') and '+chip.names[chip.ground]+' ('+chip.ground+')'):
      overvoltage.length?'Pin voltage out of range · '+overvoltage.join(', '):
      overloaded.length?'Output overload · '+overloaded.join(', '):'';
    return {key,kind,volts,enabled,levels,gates,floating,issue,changed:!!state?.changed};
  });
  const sensorReadings=modules.map(({key,kind,terminal})=>{
    const s=sensors[kind],p=soilInput(layout.parts[key],layout.parts),values=kind==='loadCell'?cellValues(layout,key):sensorValues(kind,p,env?.room);
    const cell=kind==='loadCell';
    const diff=(a:string,b:string)=>fault?0:potential(terminal(a))-potential(terminal(b));
    const v=cell?diff('E+','E-'):diff('VCC','GND');
    const issue=fault?'Supply fault':failed.has(key)?'Failed open':v<-.1?'Reversed supply':
      v<.1?(cell?'Connect E+ and E−':'Connect VCC and GND'):v<s.min-.05?'Low supply':v>(kind==='pir'?20:cell?10:5.5)?'Overvoltage':'';
    if(cell)return {key,kind,values,volts:v,issue:issue||(values[0]>values[1]*1000?'Over rated capacity':''),enabled:!issue,
      detected:false,outputs:[{name:'ΔS',volts:diff('S+','S-'),ma:0}]};
    if(!issue)next[key+':supply']=Math.round(v*1000)/1000;
    if(kind==='hxAmp'){
      const ref=diff('E+','E-'),ma=current(key+':excite');
      const valid=(channel:string)=>['+','-'].every(sign=>{
        const common=diff(channel+sign,'GND');
        return common>=1.15&&common<=ref-1.25;
      });
      const signal=(channel:string,gain:number)=>valid(channel)?
        Math.max(-8388608,Math.min(8388607,Math.round(diff(channel+'+',channel+'-')*16777216*gain/ref))):8388607;
      const outputs=[{name:'E+',volts:ref,ma}];
      for(const ch of ['A','B'])if(valid(ch))outputs.push({name:'Δ'+ch,volts:diff(ch+'+',ch+'-'),ma:0});
      const problem=issue||(Math.abs(ma)>30?'Excitation overload':'');
      return {key,kind,volts:v,values:[signal('A',128),signal('B',32),signal('A',64)],issue:problem,
        enabled:!problem,detected:false,outputs};
    }
    if(kind==='pir'&&!issue)charges[key+':hold']=values[0]?values[1]:Math.max(0,(charge[key+':hold']??0)-dt);
    const {signals,detected}=sensorOutput(kind,p,v,charge[key+':hold']>0,env?.room);
    const outputs=Object.entries(signals).filter(([name])=>name!=='AD0').map(([name])=>({
      name,volts:potential(terminal(name))-potential(terminal('GND')),ma:current(key+':sensor:'+name)
    }));
    const overload=outputs.some(o=>Math.abs(o.ma)>25);
    return {key,kind,values,volts:v,issue:issue||(overload?'Output overload':''),enabled:!issue,detected:!issue&&detected,outputs};
  });
  function inspect(controller:string|undefined,i2c:EspI2c|undefined,driven:number){
    const activeEsp=i2c?espBoards.find(b=>b.key===i2c.key):undefined;
    const nano=espBoards.find(b=>b.key===controller&&b.kind==='nano');
    const reset=(!!nano&&!controls[nano.key])||(!!controller&&['uno','unoWifi','mega'].includes(kindOf(controller))&&!controls[controller]);
    const gpio=controller?Array.from({length:avrWidth(controller)},(_,i)=>avrPin(controller,avrName(controller,i))):[];
    const grounds=controller?groundPins.map(name=>avrPin(controller,name)):[];
    const rails=controller?[avrPin(controller,'5V'),avrPin(controller,'3V3')]:[];
    const bus:LcdBus={},avrBus:LcdBus={};
    const displays=components.filter(c=>c.kind==='lcd').map(c=>{
      const key=c.key;
      const v=fault?0:drop(c);
      const kind=kindOf(key),tft=kind==='tft',pca=kind==='pcaPwm',oled=isOled(kind)||tft||pca;
      const power=v>=(pca?2.3:oled?3:4.5) && v<=5.5;
      const line=(name:string)=>root(pin(key,pca?'PCA '+name:tft?'TFT '+(name==='SCL'?'SCK':name):oled?oledId(kind,name):'LCD '+name));
      const data=line('SDA'),clock=line('SCL');
      const ground=root(c.b);
      const same=(id:string,p:typeof data)=>{
        const n=root(id);
        return n.id===p.id && Math.abs(n.v-p.v)<1e-6;
      };
      // A sketch drives only its own bus. LCD supply may come from a
      // separate regulator, but the controller must share the return path.
      const esp=i2c?activeEsp:!controller?espBoards[0]:undefined;
      const gpio=(n:number)=>esp?.pins.find(s=>s.gpio===n)?.id;
      const uno=controller;
      const sda=esp?gpio(i2c?.sda??21):uno&&avrPin(uno,'SDA');
      const scl=esp?gpio(i2c?.scl??22):uno&&avrPin(uno,'SCL');
      const gnd=esp?.ground??(uno&&avrPin(uno,'GND'));
      const onAvr=!!(activeEsp && uno && same(avrPin(uno,'GND'),ground) &&
        same(avrPin(uno,'SDA'),data) && same(avrPin(uno,'SCL'),clock));
      const linked=onAvr || gnd && sda && scl && same(gnd,ground) && same(sda,data) && same(scl,clock);
      const swapped=sda && scl && same(scl,data) && same(sda,clock);
      const tied=data.id===clock.id || [ground.id,root(c.a).id,...(esp?[root(esp.rail).id,root(esp.vin).id]:[])]
        .some(id=>data.id===id || clock.id===id);
      const supplyIssue=fault?'Supply fault':v<-.1?'Reversed supply':v>5.5?'Overvoltage':
        v<.1?'Check VCC and GND':!power?(oled?'Low supply · 3.3–5 V required':'Low supply · 5 V required'):'';
      if(kind==='oledSpi'||tft){
        const find=(name:string)=>{
          const terminal=line(name);
          if(esp)return esp.pins.find(s=>s.gpio!==undefined&&s.gpio<34&&same(s.id,terminal))?.gpio??-1;
          return controller?Array.from({length:avrWidth(controller)},(_,n)=>n)
            .find(n=>same(avrPin(controller,avrName(controller,n)),terminal))??-1:-1;
        };
        const config={mosi:find('SDA'),sck:find('SCL'),dc:find('DC'),reset:find('RES'),cs:find('CS')};
        const pins=Object.values(config);
        const issue=supplyIssue||(!gnd||!same(gnd,ground)?'Check common GND':
          reset||esp&&!controls[esp.key]?'Controller in reset':
          pins.includes(-1)?'Connect SCL, SDA, RES, DC and CS to output pins':
          tied||new Set(pins).size!==5?'SPI line short':'');
        if(power)bus[key]=issue?'power':config;
        if(tft)return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,issue,power,light:potential(pin(key,'TFT BL'))-potential(c.b)>2.6};
        return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,issue,power};
      }
      const issue=supplyIssue||(
        tied?'I²C line short':
        swapped?'SDA and SCL swapped':reset || (esp && !controls[esp.key])?'Controller in reset':!linked?'Check SDA, SCL and common GND':'');
      if(power) (onAvr?avrBus:bus)[key]=issue?'power':pca?(layout.parts[key].lcdAddress??64):oled?(layout.parts[key].lcdAddress===61?61:60):layout.parts[key].lcdAddress===63?63:'ready';
      return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,issue,power};
    });
    const digital:DigitalWiring={nets:[],sonar:[]};
    if(controller&&!reset)for(const [index,{key,kind,terminal}] of modules.entries()){
      const reading=sensorReadings[index];
      if(kind==='loadCell'||!reading.enabled||!trace(terminal('GND'),false).has(avrPin(controller,'GND')))continue;
      const connected=(label:string)=>trace(terminal(label),false);
      if(kind==='hxAmp'){
        const data=connected('DT'),clock=connected('SCK');
        const pin=gpio.findIndex(id=>data.has(id)),second=gpio.findIndex(id=>clock.has(id));
        if(pin<0||second<0||pin===second||data.has(terminal('SCK'))||
          [data,clock].some(net=>net.has(terminal('VCC'))||net.has(terminal('GND'))))continue;
        (digital.sensors??=[]).push({key,kind,pin,second,values:reading.values,press:0});
      }else if(kind==='motionImu'){
        if(connected('SDA').has(avrPin(controller,'SDA'))&&connected('SCL').has(avrPin(controller,'SCL'))){
          const high=potential(terminal('AD0'))-potential(terminal('GND'))>1.8;
          (digital.imu??=[]).push({key,address:high?105:104,values:reading.values});
        }
      }else if(kind==='dhtBlue'||kind==='dhtWhite'||kind==='dallas'||kind==='infrared'||kind==='rotary'){
        const data=kind==='dhtBlue'?'DOUT':kind==='dallas'?'DQ':kind==='infrared'?'OUT':kind==='rotary'?'CLK':'DATA';
        const pins=connected(data),pin=gpio.findIndex(id=>pins.has(id));
        const second=kind==='rotary'?gpio.findIndex(id=>connected('DT').has(id)):undefined;
        if(pin<0||second===-1||second===pin||pins.has(terminal('VCC'))||pins.has(terminal('GND')))continue;
        const signal=kind==='infrared'?remoteSignal(pressed,layout.parts):undefined;
        (digital.sensors??=[]).push({key,kind,pin,second,values:signal?[0,signal.command]:reading.values,
          ...(signal?{remote:signal.id}:{}),press:layout.parts[key].remotePress??0});
      }
    }
    if(env?.bounce)digital.switchPins=gpio.flatMap((id,i)=>[...trace(id,false)].some(name=>contacts.has(name)||/^RELAY[0-9]* /.test(name))?[i]:[]);
    if(reset) digital.reset=true;
  
    function measured(id:string) {
      const referencePin=grounds[0]??activeEsp?.ground;
      if(!referencePin || fault || tripsBySource.has(controller??i2c?.key??'')) return;
      const connected=trace(id,true);
      const reference=root(referencePin).id;
      if(!Array.from(connected).some(name=>root(name).id===reference)) return;
      return Math.round((potential(id)-potential(referencePin))*1e6)/1e6;
    }
    const channels=controller?Array.from({length:nano?8:kindOf(controller)==='mega'?16:6},(_,i)=>avrPin(controller,'A'+i)):[];
    if(controller){
      const voltage=fault||tripsBySource.has(controller)?0:potential(avrPin(controller,'5V'))-potential(grounds[0]);
      digital.avcc=Math.max(0,voltage);
      const reference=measured(avrPin(controller,'AREF'));
      if(reference!==undefined)digital.aref=reference;
    }
    const analog=channels.map(id=>{
      const volts=measured(id);
      return volts===undefined?undefined:volts+(ripple.get(id)?.offset??0)+(env?.variation ? .005*spread(id,Math.floor(clock*1000)):0);
    });
    if(analog.some(v=>v!==undefined)) digital.analog=analog.map(v=>Math.min(5,Math.max(0,v??0)));
    const trimmers=pots.map(({key,w,percent})=>{
      const connected=trace(w,false);
      return {key,percent,volts:measured(w),inputs:(activeEsp?activeEsp.pins.filter(s=>s.adc).map(s=>s.id):channels).filter(id=>connected.has(id))};
    });
    const visited=new Set<number>();
    for(const [i,id] of gpio.entries()) {
      if(visited.has(i)) continue;
      const connected=trace(id,false);
      const pins=gpio.flatMap((name,index)=>connected.has(name)?[index]:[]);
      pins.forEach(pin=>visited.add(pin));
      let level=grounds.some(name=>connected.has(name))?false:rails.some(name=>connected.has(name))?true:undefined;
      if(level===undefined) {
        // External pull resistors set the idle state when the AVR pin is an input.
        const throughResistors=trace(id,true,pins.length>1?controller:undefined);
        const pulled=grounds.some(name=>throughResistors.has(name)) || rails.some(name=>throughResistors.has(name));
        const ground=grounds[0]?root(grounds[0]):undefined;
        const signal=root(id);
        const voltage=(volts[nodes.get(signal.id)??-1]??0)+signal.v-
          ((ground?volts[nodes.get(ground.id)??-1]:0)??0)-(ground?.v??0);
        const external=shared && activeEsp?.pins.some(p=>p.gpio!==undefined && throughResistors.has(p.id) &&
          ['high','low'].includes(layout.parts[activeEsp.key].gpio?.[p.gpio]??''));
        const peer=terminals?.some(b=>b.key!==controller&&grounds.some(g=>trace(g,false).has(b.ground))&&
          b.contacts.some(p=>p.output&&throughResistors.has(p.id)));
        if(pulled||external||peer) level=voltage>=3?true:voltage<=1.5?false:undefined;
      }
      if(level!==undefined || pins.length>1) digital.nets.push({pins,level});
    }
    // Optional optical fork with a virtual three-wire harness to a free
    // interrupt pin, board 5 V and GND. Bare slotted discs stay passive.
    if(controller&&!reset&&(digital.avcc??0)>=4.5){
      const discs=Object.entries(layout.parts).filter(([k,p])=>!p.hidden&&kindOf(k)==='encoderDisc'&&p.pickup?.board===controller);
      for(const [key,p] of discs){
        const n=p.pickup!.pin;
        if(!p.deck||discs.filter(([,q])=>q.pickup!.pin===n).length!==1||
           (driven&(1<<n))||layout.wires.some(w=>w.a===gpio[n]||w.b===gpio[n])||
           digital.nets.some(net=>net.pins.includes(n)))continue;
        const shaft=Object.entries(layout.parts).find(([id,m])=>{
          if(m.hidden||kindOf(id)!=='ttMotor'||m.deck!==p.deck)return false;
          const axle=worldPoint(m,{x:-22,z:0});
          return Math.hypot(p.x-axle.x,p.z-axle.z)<18;
        });
        if(shaft)(digital.encoders??=[]).push({key,pin:n,hz:Math.abs(charge[shaft[0]+':rpm']??0)*20/60});
      }
    }
    const sonars=components.filter(c=>c.kind==='sonar').map(c=>{
      const volts=fault?0:drop(c);
      const ground=trace(c.b,false);
      const holes=layout.parts[c.key].holes;
      const signals=['TRIG','ECHO'].map((name,i)=>trace(net(holes?.[i+1]??pin(c.key,'SONAR '+name)),false));
      const pins=activeEsp?.pins.filter(p=>p.gpio!==undefined&&!p.flash);
      const trig=pins?pins.find(p=>!p.inputOnly&&signals[0].has(p.id))?.gpio??-1:gpio.findIndex(id=>signals[0].has(id));
      let echo=pins?pins.find(p=>signals[1].has(p.id))?.gpio??-1:gpio.findIndex(id=>signals[1].has(id));
      const returns=activeEsp?[activeEsp.ground]:grounds;
      const supplies=activeEsp?[activeEsp.rail,activeEsp.vin]:rails;
      const tied=signals.some(signal=>[...supplies,...returns,c.a,c.b].some(id=>signal.has(id)));
      // HC-SR04 drives ECHO at its supply voltage. Resolve the series and
      // shunt legs of an external divider before accepting an ESP input.
      let echoVoltage=volts;
      if(pins && echo<0) {
        const opposite=(part:Branch,group:Set<string>)=>group.has(part.a)?part.b:group.has(part.b)?part.a:undefined;
        for(const upper of branches.filter(b=>b.kind==='resistor'&&kindOf(b.key)==='resistor')){
          const middle=opposite(upper,signals[1]);
          if(!middle)continue;
          const junction=trace(middle,false);
          const candidate=pins.find(p=>junction.has(p.id));
          if(candidate?.gpio===undefined||ground.has(candidate.id)||supplies.some(s=>junction.has(s)))continue;
          const lower=branches.find(b=>b.kind==='resistor' && ground.has(opposite(b,junction)??''));
          echoVoltage=lower?volts*lower.ohms/(upper.ohms+lower.ohms):volts;
          echo=candidate.gpio;
          break;
        }
      }
      const echoDriven=activeEsp?['high','low'].includes(layout.parts[activeEsp.key].gpio?.[echo]??''):!!outputMode(echo,driven,0,boards?.find(b=>b.key===controller)?.extended);
      const issue=fault?'Supply fault':volts<-.1?'Reversed supply':volts<4.5?'Connect 5 V and GND':
        volts>5.5?'Overvoltage':!returns.some(name=>ground.has(name))?'Connect common GND':
        tied || (trig>=0 && trig===echo)?'TRIG or ECHO shorted':trig<0 || echo<0?'Connect TRIG and ECHO to controller pins':
        echoDriven?'Set the ECHO pin to INPUT':
        activeEsp && echoVoltage>3.6?'ECHO overvoltage · add a 3.3 V divider':
        activeEsp && echoVoltage<2.475?'ECHO below input HIGH threshold':'';
      const distance=Object.hasOwn(distances,c.key)?distances[c.key]:50;
      if(!issue) digital.sonar.push({key:c.key,trig,echo,distance});
      return {key:c.key,volts,issue,trig,echo,distance};
    });
    return {bus,avrBus,displays,digital,sonars,trimmers};
  }
  const ports=new Map<string,ReturnType<typeof inspect>>();
  function portFor(key:string){
    const existing=ports.get(key);
    if(existing)return existing;
    const board=boards?.find(b=>b.key===key);
    if(!board)return;
    const view=inspect(board.esp?undefined:key,board.esp,board.driven);
    ports.set(key,view);
    return view;
  }
  // Use the solved supply and physical SPI nets, independent of GPIO direction
  // at the instant the sketch calls begin().
  function storage(board:string,cs:number){
    const b=enabled.find(b=>b.key===board);
    if(!b)return;
    const pins=b.esp?[cs,18,23,19]:kindOf(board)==='mega'?[cs,52,51,50]:[cs,13,11,12];
    if(new Set(pins).size!==4||pins.some(n=>failed.has(board+':io'+n)))return;
    const paths=pins.map(n=>b.contacts.find(c=>c.n===n)?.id);
    const matched=readers.filter(r=>r.volts>=4.3&&r.volts<=5.5&&physical(pin(r.key,'SD GND')).has(b.ground)&&
      ['CS','SCK','MOSI','MISO'].every((name,i)=>{
        const path=physical(pin(r.key,'SD '+name));
        return paths[i]&&path.has(paths[i]!)&&!paths.some((id,j)=>i!==j&&id&&path.has(id))&&![...path].some(id=>supplyNets.has(id));
      }));
    if(matched.length===1)return Object.values(layout.parts).find(p=>p.reader===matched[0].key&&!p.hidden)?.cardId;
  }
  const players=components.filter(c=>c.kind==='dfPlayer').map(c=>{
    const key=c.key,volts=fault?0:drop(c);
    const path=(name:string)=>physical(pin(key,'DF '+name));
    const out1=path('SPK1'),out2=path('SPK2'),ground=path('GND');
    const short=out1.has(pin(key,'DF SPK2'))||[...out1,...out2].some(id=>
      supplyNets.has(id)||ground.has(id)||path('VCC').has(id)||pads?.some(p=>p.id===id));
    const loads=components.filter(s=>s.kind==='speaker'&&
      (out1.has(s.a)&&out2.has(s.b)||out2.has(s.a)&&out1.has(s.b)));
    const speaker=!short&&loads.length===1?loads[0].key:undefined;
    const card=Object.values(layout.parts).find(p=>p.reader===key&&!p.hidden)?.cardId;
    const usbDrive=layout.parts[key].usbInserted?layout.parts[key].usbDrive:undefined;
    const media=card??usbDrive;
    const powered=volts>=3.2&&volts<=5.05&&!fault;
    const issue=volts<3.2?'Low supply':volts>5.05?'Overvoltage':short?'Speaker output short':loads.length>1?'Speaker overload':'';
    const routes=enabled.flatMap(b=>{
      if(!ground.has(b.ground)||!powered||!media)return [];
      const rx=path('RX'),tx=path('TX');
      if([...rx,...tx].some(id=>supplyNets.has(id))||rx.has(pin(key,'DF TX')))return [];
      const input=b.contacts.filter(p=>tx.has(p.id));
      // A 3.3 V ESP TX can drive RX directly. Keep the series resistor
      // requirement for a 5 V AVR and exclude input-only ESP pads.
      const output=b.contacts.filter(p=>!p.inputOnly&&((b.esp&&rx.has(p.id))||passive.some(r=>r.ohms>=470&&r.ohms<=4700&&
        (rx.has(r.a)&&physical(r.b).has(p.id)||rx.has(r.b)&&physical(r.a).has(p.id)))));
      if(input.length!==1||output.length!==1||input[0].n===output[0].n)return [];
      return [{key,board:b.key,rx:input[0].n,tx:output[0].n,card:media,...(usbDrive?{mediaMask:card?3:1}:{})}];
    });
    next[key+':powered']=Number(powered);
    const busy=!!media&&powered&&!!boards?.some(b=>b.audioLoad?.[key]?.playing);
    const keys:string[]=[];
    if(powered&&media&&controls[key+':powered']){
      const voltage=(name:string)=>potential(pin(key,'DF '+name))-potential(c.b);
      if(voltage('IO1')<.8)keys.push('prev');
      if(voltage('IO2')<.8)keys.push('next');
      // DFRobot ADKey board with the decoder's internal 22 kOhm pullups.
      const ladder=[0,3000,6200,9100,15000,24000,33000,51000,100000,220000];
      for(const side of [1,2]){
        const v=voltage('ADKEY'+side);
        const index=ladder.findIndex(r=>Math.abs(v-3.3*r/(22000+r))<.085);
        if(index<0)continue;
        const action=side===2?'track'+(index+5):index<4?'track'+(index+1):
          ['prevUp','nextDown','toggle','all','','mode'][index-4];
        if(action)keys.push(action);
      }
    }
    const busyNet=path('BUSY');
    const busyPins=enabled.flatMap(b=>!ground.has(b.ground)?[]:
      b.contacts.filter(p=>busyNet.has(p.id)).map(p=>({
        board:b.key,pin:p.n,output:p.output,
        level:portFor(b.key)?.digital.nets.find(net=>net.pins.includes(p.n))?.level
      })));
    next[key+':playing']=Number(busy);
    const ac=speaker&&!issue?audio.get(key)??silence:silence;
    const rms=ac.rms*volts,amps=ac.amps*volts,watts=ac.watts*volts*volts;
    const nominalOhms=speaker?layout.parts[speaker].speakerOhms??8:8;
    return {key,volts,ma:Math.abs(volts)*1000/c.ohms,card,usbDrive,speaker,nominalOhms,powered,issue,routes,busy,busyPins,keys,
      rms,amps,watts,impedance:amps>0?rms/amps:0};
  });
  const readers=components.filter(c=>c.kind==='sdModule').map(c=>({key:c.key,volts:fault?0:drop(c),
    inserted:Object.values(layout.parts).some(p=>p.reader===c.key)}));
  const storageCards=new Map<string,string>();
  if(readers.length)for(const board of enabled){
    const selects=readers.map(r=>physical(pin(r.key,'SD CS')));
    for(const pad of board.contacts){
      if(pad.inputOnly||!selects.some(net=>net.has(pad.id)))continue;
      const id=storage(board.key,pad.n);
      if(id)storageCards.set(board.key+':'+pad.n,id);
    }
  }
  const buzzers=components.filter(c=>c.kind==='speaker'||c.kind==='activeBuzzer'||c.kind==='passiveBuzzer').map(c=>{
    const plus=signalPath(c.a),minus=signalPath(c.b);
    const pins=pads?.filter(p=>p.output&&(plus.has(p.id)||minus.has(p.id))).map(p=>p.channel)??activeEsp?.pins.flatMap(s=>s.gpio!==undefined && (plus.has(s.id)||minus.has(s.id))?[s.gpio]:[])??[];
    if(!terminals)gpio.forEach((id,i)=>{if(i<32&&(driven&(1<<i)) && (plus.has(id)||minus.has(id)))pins.push(activeEsp?64+i:i);});
    const amplifier=players.find(p=>p.speaker===c.key&&!p.issue);
    const volts=amplifier?amplifier.rms:fault?0:drop(c);
    const ma=amplifier?1000*amplifier.amps:1000*Math.abs(volts)/c.ohms;
    return {key:c.key,speaker:c.kind==='speaker',active:c.kind==='activeBuzzer',volts,ma,pins,
      rms:!!amplifier,impedance:amplifier?.impedance??0,watts:amplifier?.watts??Math.abs(volts)*ma/1000,
      bypassed:trace(c.a,false).has(c.b)};
  });
  // Resolve PWM by actual nets, including mounted carrier pins and multi-board channels.
  function logic(input:string,ground:string){
    const path=signalPath(input),common=trace(ground,false);
    function duty(id:number){return Math.min(1,Math.max(0,pwm?.[id]??NaN));}
    if(terminals){
      for(const board of terminals)for(const pad of board.contacts)if(path.has(pad.id)){
        if(!common.has(board.ground))return NaN;
        if(pad.output&&enabled.includes(board)&&pwm?.[pad.channel]!==undefined)return duty(pad.channel);
      }
    }else{
      for(const board of espBoards)for(const pad of board.pins){
        if(pad.gpio===undefined||!path.has(pad.id))continue;
        if(!common.has(board.ground))return NaN;
        const channel=pad.gpio+(board.kind==='nano'&&i2c?64:0);
        if(controls[board.key]&&pwm?.[channel]!==undefined&&!pad.inputOnly)return duty(channel);
      }
      for(const key of controllers)if(kindOf(key)==='uno')for(let n=0;n<14;n++){
        if(!path.has(pin(key,'D'+n)))continue;
        if(!common.has(pin(key,'GND')))return NaN;
        const channel=n+(i2c?64:0);
        if((driven&(1<<n))&&pwm?.[channel]!==undefined)return duty(channel);
      }
    }
  }
  const devices:PowerReading[]=[];
  if(env?.variation||averaged.size)charges['$time']=clock+dt;
  const thermal:{key:string;watts:number;temperature:number;limit:number;burned:boolean}[]=[];
  // First-order thermal RCs for representative parts, not manufacturer limits.
  function heat(key:string,watts:number,resistance:number,tau:number,limit:number){
    const id=key+':temp',old=charge[id]??ambient;
    const temperature=charges[id]=thermalStep(old,watts,resistance,tau,dt,ambient);
    const burned=temperature>=limit||failed.has(key);
    if(burned)charges[key+':burned']=1;
    thermal.push({key,watts,temperature,limit,burned});
    return temperature;
  }
  for(const key of failed)if(layout.parts[key]&&!['led','rgb'].includes(kindOf(key)))
    charges[key+':burned']=1;
  for(const b of buzzers)if(b.speaker){
    const copper=coilResistance(layout.parts[b.key].speakerOhms??8,charge[b.key+':temp']??25);
    heat(b.key,b.rms?(b.ma/1000)**2*copper:b.watts,145,16,130);
  }
  for(const servo of servos)heat(servo.key,Math.abs(servo.volts)*servo.ma/1000*(servo.stalled?1:.7),62,35,135);
  for(const amp of players)heat(amp.key,Math.max(0,amp.volts*amp.ma/1000-amp.watts),105,24,150);
  function milliamps(c:typeof components[number]):number {
    if(fault || ((c.kind==='led'||c.kind==='diode')&&!active.has(c.key))) return 0;
    const region=regions.get(c);
    if(region)return 1000*(region.g*drop(c)+region.gm*drop(channels.get(c)!.input)+region.offset);
    if(c.limit!==undefined&&limited.has(c.key))return -1000*c.limit;
    return 1000*(drop(c)-c.knee)/c.ohms;
  }
  const transistors=switches.map(({key,spec,input,out,body})=>{
    const drive=fault?0:drop(input),volts=fault?0:drop(out),inputMA=milliamps(input);
    const ma=milliamps(out)-(body?milliamps(body):0);
    const watts=(Math.abs(volts*ma)+Math.abs(drive*inputMA))/1000;
    const temperature=heat(key,watts,spec.thermal,spec.tau,150);
    const issue=Math.abs(ma)>1000*spec.amps?'Overcurrent':volts>spec.volts?'Breakdown voltage exceeded':
      spec.type==='MOSFET'&&Math.abs(drive)>20?'Gate voltage exceeded':
      spec.type!=='MOSFET'&&drive< -5?'Reverse base voltage exceeded':undefined;
    const state=body&&milliamps(body)>.001?'Body diode':regions.get(out)?.state??'Off';
    return {key,drive,volts,ma,inputMA,watts,temperature,issue,state};
  });
  function current(key:string) {
    const c=components.find(c=>c.key===key);
    return c?milliamps(c):0;
  }
  function delivered(id:string) {
    const group=new Set([net(id)]);
    for(const k of group)for(const to of ideal.get(k)??[])group.add(to);
    return components.reduce((total,c)=>total+milliamps(c)*(Number(group.has(c.a))-Number(group.has(c.b))),0);
  }
  for(const [key,p] of Object.entries(layout.parts)) {
    const kind=kindOf(key);
    if(p.hidden || !isPowerPart(kind)) continue;
    const reading=readPart(key,kind,layout,tripsBySource.get(key)??fault,potential,current,delivered,next,logic);
    if(kind==='driver'||kind==='tbBridge'||kind==='lBridge'){
      if(failed.has(key)){
        reading.issue='Output stage failed from overheating';
        reading.channels=[0,0];
        if(kind!=='driver')for(let i=0;i<4;i++)next[key+':out'+i]=-1;
      }else{
        const loss=components.filter(c=>c.key.startsWith(key+':out'))
          .reduce((sum,c)=>sum+(milliamps(c)/1000)**2*c.ohms,0);
        reading.temperature=heat(key,loss,85,20,150);
      }
    }
    if(failed.has(key)&&(kind==='diode'||kind==='capacitor'||isHolder(kind))){
      reading.issue='Failed open';reading.enabled=false;reading.ma=0;
      continue;
    }
    if(kind==='diode'&&!failed.has(key))heat(key,Math.abs(reading.volts*reading.ma)/1000,p.diode==='1N4148'?300:70,12,150);
    if(kind==='buck'||kind==='boost'){
      const id=key+':'+kind+'Temp',loss=Math.max(0,(reading.inputMa??current(key))*reading.volts-(reading.output??0)*reading.ma)/1000;
      const temp=reading.temperature=charges[id]=thermalStep(charge[id]??ambient,loss,48,28,dt,ambient);
      charges[key+':hot']=Number(temp>=135||!!charge[key+':hot']&&temp>95);
      if(charge[key+':hot']){next[key]=0;next[key+':load']=0;reading.enabled=false;reading.issue='Thermal shutdown';}
    }
    if(kind==='waterPump'&&['+','−'].some(sign=>[...signalPath(pin(key,'PUMP '+sign))].some(id=>
      /^(?:U[0-9]+ |MEGA\d* |NANO\d* |R4\d* )?D[0-9]+$/.test(id)||
      espBoards.some(board=>board.pins.some(p=>p.gpio!==undefined&&p.id===id))))){
      reading.enabled=false;reading.issue='GPIO overload risk · use a motor driver';
    }
    if(kind==='ttMotor'||kind==='conveyor'){
      const terminal=kind==='conveyor'?'BELT ':'TT ';
      const amps=charges[key+':amps']=reading.ma/1000;
      // Estimate the sub-step turn-off transient from stored winding energy.
      const previous=charge[key+':amps']??0;
      if(Math.abs(previous)>.03&&Math.abs(amps)<Math.abs(previous)*.1){
        const plus=trace(pin(key,terminal+'+'),false),minus=trace(pin(key,terminal+'−'),false);
        const clamp=components.find(c=>c.kind==='diode'&&!c.key.includes(':')&&
          (previous>0?minus.has(c.a)&&plus.has(c.b):plus.has(c.a)&&minus.has(c.b)));
        const bridged=[...plus,...minus].some(id=>/^(?:DRV|L298N|TB)\d* /.test(id));
        reading.flyback=clamp?clamp.knee+Math.abs(previous)*clamp.ohms:bridged?.9:Math.min(90,.0008*Math.abs(previous)/.00001);
        if(reading.flyback>5)reading.issue='Inductive spike · '+reading.flyback.toFixed(1)+' V est.';
      }
      const direction=Math.sign(reading.ma);
      const jammed=p.deck&&charge[p.deck+':blocked']&&direction===charge[key+':direction'];
      charges[key+':direction']=direction;
      let load=p.loadPercent??0;
      if(kind==='conveyor'){
        // Bearing drag and belt friction with the cargo resting on the top run.
        let grams=0;
        for(const q of Object.values(layout.parts))if(!q.hidden&&q.support===key)grams+=q.massGrams??25;
        load=Math.min(100,load+4+grams*.025);
      }
      charges[key+':rpm']=advanceMotor(reading,charge,dt,jammed?100:load,kind==='conveyor'||!!(p.wheel||p.rearWheel),ambient);
      if(jammed&&direction){
        reading.rpm=charges[key+':rpm']=0;
        reading.stalled=true;reading.issue='Blocked · stalled motor';
      }
      charges[key+':temperature']=reading.temperature??25;
      charges[key+':burned']=Number(failed.has(key)||(reading.temperature??25)>=150);
      if(charges[key+':burned']){reading.issue='Winding failed from overheating';reading.rpm=0;charges[key+':rpm']=0;}
      for(const sign of ['+','−']){
        const path=signalPath(pin(key,terminal+sign));
        if([...path].some(id=>/^(?:U[0-9]+ )?D[0-9]+$/.test(id))||
          espBoards.some(board=>board.pins.some(p=>p.gpio!==undefined&&path.has(p.id))))
          reading.issue='GPIO overload risk · use a motor driver';
      }
    }
    const sceneLux=kind==='ldr'?roomLux(env):undefined;
    if(sceneLux!==undefined){
      let lux=sceneLux;
      for(const led of readings)if(led.state==='On'){
        const lamp=layout.parts[led.part??led.key];
        if(lamp)lux+=led.ma*5000/(100+(p.x-lamp.x)**2+(p.z-lamp.z)**2);
      }
      charges[key+':lux']=lux;reading.ohms=components.find(c=>c.key===key)?.ohms;
    }
    devices.push(reading);
    if(kind==='capacitor'){
      reading.ripple=ripple.get(components.find(c=>c.key===key)?.a??'')?.pp;
      charges[key]=fault?charge[key]??0:reading.volts-reading.ma*capacitorEsr/1000;
      const rating=p.rating??160;
      const stress=Math.max(0,reading.volts/rating-1,-reading.volts-.05);
      const id=key+':stress';
      charges[id]=Math.max(0,(charge[id]??0)+dt*(stress?stress*stress:-.5));
      if(charges[id]>=1)charges[key+':burned']=1;
      heat(key,capacitorEsr*(reading.ma/1000)**2+Math.abs(reading.volts)*(reading.leak??0)/1000,95,24,110);
    }
    if(isHolder(kind)){
      const capacity=capacityOf(p),id=key+':mah';
      const start=Math.max(0,Math.min(capacity,charge[id]??initialCapacity(p)));
      reading.remainingMah=charges[id]=Math.min(capacity,Math.max(0,start-(reading.ma<0?reading.ma*.94:reading.ma)*dt/3600));
      reading.soc=100*charges[id]/capacity;
      const pack=kind==='battery'?1:kind==='batteryPair'?2:kind==='batteryTriple'?3:4;
      reading.openCircuitVolts=cellVoltage(start/capacity)*pack;
      reading.sag=reading.enabled&&start>0?Math.max(0,reading.openCircuitVolts-reading.volts):0;
      const old=charge[key+':sag']??0;
      charges[key+':sag']=old+(.02*pack*Math.max(0,reading.ma)/1000-old)*(-Math.expm1(-dt/.8));
      const cellStress=Math.max(0,-reading.volts,reading.volts/pack-4.21,Math.abs(reading.ma)/capacity-(reading.ma<0?1:5));
      charges[key+':stress']=Math.max(0,(charge[key+':stress']??0)+dt*(cellStress?cellStress**2:-.5));
      if(charges[key+':stress']>2)charges[key+':burned']=1;
      heat(key,(reading.ma/1000)**2*cellResistance(p,start/capacity)*pack,24,110,85);
      if(!reading.remainingMah&&reading.enabled&&!reading.issue&&reading.ma>=0){reading.enabled=false;reading.issue='Battery depleted';}
    }
    if(kind==='relay'&&charge[key+':contact']!==undefined){
      const id=key+':contact',target=Number(reading.enabled);
      const state=charge[id];
      charges[id]=target;
      if(env?.bounce){
        const age=charge[key+':edge']??0;
        const last=charge[key+':target']??state;
        const edge=charges[key+':edge']=target!==last?0:Math.min(.01,age+Math.min(.003,dt));
        charges[key+':target']=target;
        if(edge<.008)charges[id]=edge<.002||edge>=.004&&edge<.006?1-target:target;
        const amps=Math.abs(current(key+':switch'))/1000;
        const opened=state!==charges[id];
        reading.arc=charges[key+':arc']=opened?amps*Math.abs(reading.volts)*.001:Math.max(0,(charge[key+':arc']??0)*(1-dt/.15));
      }
      reading.enabled=!!state;
      if(target!==charge[id]&&!reading.issue)reading.issue=target?'Pulling in':'Releasing';
    }
  }
  const uno=unoBoards.map(board=>{
    const tripped=tripsBySource.has(board.key);
    const voltage=fault||tripped?0:potential(board.rail)-potential(board.gnd);
    const vin=fault?0:potential(pin(board.key,'VIN'))-potential(board.gnd);
    const power=voltage>=2.7&&voltage<=5.5;
    const heldReset=power&&potential(pin(board.key,'RESET'))-potential(board.gnd)<voltage*.3;
    next[board.key]=Number(power&&!heldReset);
    const family=kindOf(board.key);
    const regulated=family==='unoWifi'?vin>=6&&vin<=24:vin>=7&&vin<=12;
    next[board.key+':reg']=Number(regulated);
    next[board.key+':vinLoad']=board.p.usb===false&&regulated?
      Math.round(Math.max(0,delivered(board.rail))*1000/vin)/1e6:0;
    const currents=Array.from({length:avrWidth(board.key)},(_,i)=>-current(board.key+':io'+i));
    const usage=pinLoads(currents,family);
    const contacts=currents.map((ma,n)=>({pin:n,ma:Math.abs(ma),overload:Math.abs(ma)>usage.limit+1e-4}));
    const portOverload=kindOf(board.key)==='uno'&&[[0,1,2,3,4,14,15],[5,6,7,8,9,10,11,12,13,16,17,18,19]]
      .some(group=>group.reduce((sum,n)=>sum+Math.abs(currents[n]),0)>100);
    const usb=layout.parts[board.key].usb!==false;
    const aux=Math.max(0,delivered(pin(board.key,'3V3')));
    const load=Math.max(0,delivered(board.rail))+aux;
    const loss=(usb?0:(family==='unoWifi'?voltage*.12:Math.max(0,vin-voltage))*load/1000)+1.7*aux/1000;
    const protection=boardProtection(board.key,family,usb,load,loss,currents,charge,charges,dt,ambient);
    protectedBoards.push(protection);
    const issue=fault||tripped?'Supply fault':protection.issue|| (voltage<2.7?'Brownout · supply below 2.7 V':
      voltage>5.5?'5 V overvoltage':heldReset?'RESET held low':voltage<4.5?'Low 5 V supply':usage.overload||portOverload?'GPIO current overload':'');
    return {key:board.key,volts:voltage,power,enabled:power&&!heldReset,contacts,...usage,issue};
  });
  const esp=espBoards.map(board=>readEsp(board,tripsBySource.get(board.key)??fault,next,potential,current,(a,b)=>{
    const reference=root(b).id;
    return root(a).id===reference || Array.from(trace(a,true)).some(id=>root(id).id===reference);
  },delivered));
  for(const b of esp)if(b.kind==='espCam'&&b.enabled){
    const card=Object.values(layout.parts).find(p=>p.reader===b.key&&!p.hidden)?.cardId;
    if(card)for(const [cs,pins] of [[254,[2,14,15]],[253,[2,4,12,13,14,15]]] as const)
      if(!b.contacts.some(c=>pins.some(n=>c.gpio===n)&&(c.issue||['high','low'].includes(layout.parts[b.key].gpio?.[c.gpio!]??''))))storageCards.set(b.key+':'+cs,card);
  }
  const resistors=components.filter(c=>c.kind==='resistor'&&layout.parts[c.key]&&kindOf(c.key)==='resistor').map(c=>{
    const watts=fault?0:drop(c)**2/c.ohms;
    const rating=resistorPackage(layout.parts[c.key].resistorWatts).watts;
    // Approximate free-air heating. Preserve the ¼ W model (300 K/W,
    // 15 s) and give larger bodies more thermal mass at equal resistance.
    const temperature=heat(c.key,watts,75/rating,15*Math.sqrt(rating/.25),155);
    return {key:c.key,watts,rating,temperature,overloaded:watts>rating};
  });
  for(const [i,b] of esp.entries()){
    const {rail,vin,key,kind}=espBoards[i];
    const usb=layout.parts[key].usb!==false&&(kind!=='espCam'||Object.entries(layout.parts).some(([id,p])=>p.host===key&&kindOf(id)==='camMb'&&!p.hidden));
    const railMa=Math.max(0,delivered(rail));
    const inputMa=Math.max(0,delivered(vin));
    const loss=kind==='nano'&&usb?0:Math.max(0,b.input-b.volts)*railMa/1000;
    const currents=Array.from({length:40},(_,n)=>current(key+':io'+n));
    const protection=boardProtection(key,kind,usb,kind==='nano'?railMa:inputMa,loss,currents,charge,charges,dt,ambient);
    protectedBoards.push(protection);
    if(protection.issue&&!fault)b.issue=protection.issue;
    for(const c of b.contacts)if(c.adc&&c.v!==undefined)
      c.v=Math.max(0,c.v+(ripple.get(c.id)?.offset??0)+(env?.variation ? .002*spread(c.id,Math.floor(clock*1000)):0));
  }
  const wireLoss=components.filter(c=>c.key.startsWith('$wire')).map(c=>{
    const index=Number(c.key.slice(5)),ma=Math.abs(milliamps(c));
    const temperature=wireTemperature(layout.wires[index],ma,charge,charges,dt,ambient);
    return {index,ohms:c.ohms,drop:Math.abs(drop(c)),ma,temperature};
  });
  // Lazy, read-only probes. Never short the two selected nodes to measure current.
  function instruments(){
    const graph=new Map<string,Set<string>>();
    const key=(socket:string)=>root(net(socket)).id;
    const passive:{a:string;b:string;ohms:number}[]=[];
    const unsafe=new Set(sources.map(key));
    const branchCurrents=components.map(c=>{
      const a=key(c.a),b=key(c.b);
      if(!graph.has(a))graph.set(a,new Set());
      if(!graph.has(b))graph.set(b,new Set());
      if((c.kind!=='led'&&c.kind!=='diode')||active.has(c.key)){
        graph.get(a)!.add(b);graph.get(b)!.add(a);
      }
      if((c.kind==='resistor'||c.key.startsWith('$wire'))&&!c.knee)
        passive.push({a,b,ohms:c.ohms});
      else {unsafe.add(a);unsafe.add(b);}
      return {id:c.key,a:c.a,b:c.b,ma:milliamps(c)};
    });
    function island(id:string){
      const group=new Set([key(id)]);
      for(const node of group)for(const other of graph.get(node)??[])group.add(other);
      return group;
    }
    function voltage(a:string,b:string){
      if(!a||!b||fault||!island(a).has(key(b)))return null;
      const read=(p:string)=>potential(net(p))+(ripple.get(net(p))?.offset??0);
      return read(a)-read(b);
    }
    function ohms(a:string,b:string){
      if(!a||!b||fault)return null;
      for(const group of [island(a),island(b)])for(const id of group)if(unsafe.has(id))return null;
      return equivalentResistance(passive,key(a),key(b));
    }
    function signal(a:string,b:string){
      if(voltage(a,b)===null)return;
      const path=trace(net(a),false),common=trace(net(b),false);
      if(path.has(net(b)))return;
      let match;
      for(const board of enabled){
        if(!common.has(board.ground))continue;
        for(const p of board.contacts){
          if(!path.has(p.id)||!p.output)continue;
          if(match)return; // Two drivers do not define a single digital trace.
          const tone=boards?.[p.channel/channelStride|0]?.tones?.[p.n];
          const timing=tone&&tone.hz>0&&tone.duty>0&&tone.duty<1?tone:undefined;
          const rail=board.esp?espBoards.find(e=>e.key===board.key)?.rail:avrPin(board.key,'5V');
          const high=rail&&voltage(rail,b);
          if(!high||high<=0)return;
          match={key:board.key,pin:p.n,high,timing,esp:!!board.esp};
        }
      }
      return match;
    }
    const pulse=(a:string,b:string)=>signal(a,b)?.timing;
    function filtered(a:string,b:string){
      const value=voltage(a,b);
      if(value===null)return;
      const wave=ripple.get(net(a))??ripple.get(net(b));
      if(!wave?.pp)return;
      const sign=ripple.has(net(a))?1:-1;
      if(!trace(wave.negative,false).has(net(sign>0?b:a)))return;
      return {...wave,sign,mean:value-sign*wave.offset};
    }
    return {voltage,ohms,pulse,signal,filtered,branchCurrents};
  }
  // Intermediate regulator and motor feedback passes are invisible to
  // firmware. Inspect the final voltages once, retaining early DFPlayer
  // BUSY reads and the original board order.
  return {solverFault:fault,logicICs,steppers,charges,finish};
  function finish(){
    const routes=enabled.length?serialRoutes(enabled,physical,supplyNets,passive):[];
    const spi=enabled.length>1?{boards:enabled,links,rails:supplyNets,resistors:passive}:undefined;
    const wireLinks=enabled.some(b=>b.address)?wireRoutes(enabled,id=>trace(id,false),supplyNets,potential):[];
    const views=boards?.map(b=>portFor(b.key)!)??[];
    const primary=views[0]??inspect(controller,i2c,driven);
    const {bus,avrBus,digital}=primary;
    const displays=primary.displays.map((d,i)=>views.find(v=>!v.displays[i].issue)?.displays[i]??d);
    const sonars=primary.sonars.map((d,i)=>views.find(v=>!v.sonars[i].issue)?.sonars[i]??d);
    const trimmers=primary.trimmers.map((d,i)=>views.find(v=>v.trimmers[i].inputs.length)?.trimmers[i]??d);
    const result={closedKeys,sensorReadings,transistors,logicICs,steppers,instruments,links,protectedBoards,wireLoss,thermal,ports,spi,wireLinks,routes,uart,avrBus,esp,uno,resistors,devices,charges,trimmers,readings,solverFault:fault,faultSource:fault?undefined:tripsBySource.keys().next().value,fault:fault||tripsBySource.values().next().value||"",bus,displays,servos,sonars,digital,buzzers,readers,storageCards,players};
    // Keep local probe closures out of transferable worker snapshots.
    Object.defineProperty(result,'instruments',{enumerable:false});
    return result;
  }
}

// Include closed switches and solder bridges, but stop at loads and sources.
export function connectedNet(links:Map<string,Set<string>>,socket:string){
  const ids=new Set([net(socket)]);
  for(const id of ids)for(const to of links.get(id)??[])ids.add(to);
  return ids;
}
