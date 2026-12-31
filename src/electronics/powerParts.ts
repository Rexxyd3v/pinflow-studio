import {roomLux} from '../circuit/room.ts';
import {stampBridge,readBridge} from './dualBridge.ts';
import {boostSpec} from '../circuit/controllerModules.ts';
import {spread} from './physicalEffects.ts';
import {cellVoltage,initialCapacity,motorThermal,usableCapacity,cellResistance} from './electronics.ts';
import {diodeProfiles} from './componentValues.ts';
import {installedCells,holderSlots,isHolder,kindOf,net,pin,terminals,type Layout,type PowerPart} from '../circuit/bench.ts';

export type Charge=Readonly<Record<string,number>>;
export type Controls=Record<string,number>;
export type Element={key:string;a:string;b:string;kind:'resistor'|'diode'|'capacitor'|'cell'|'load';ohms:number;knee:number};
export type PowerReading={key:string;kind:PowerPart;volts:number;ma:number;issue:string;
  inputMa?:number;
  ripple?:number;efficiency?:number;flyback?:number;arc?:number;leak?:number;temperature?:number; torque?:number; stalled?:boolean; soc?:number; openCircuitVolts?:number; sag?:number; indicatorMa?:number; rpm?:number; channels?:number[]; remainingMah?:number;ohms?:number;output?:number;enabled?:boolean;power?:boolean;signal?:number;meter?:number};
export const stepSeconds=.02;
// Educational lumped parameters. Charge holds the previous accepted time step.
export const capacitorEsr=.35;
export const capacityOf=usableCapacity;
export function motorModel(volts:number,percent:number,moving:boolean,temperature=25){
  const load=Math.min(1,Math.max(0,percent/100));
  // Estimate winding resistance and available torque at this temperature.
  const copper=1+.00393*Math.max(0,temperature-25);
  const speed=load>=1?0:Math.max(0,Math.min(1.2,volts/5)-load*copper);
  const stalled=load>0&&speed===0;
  const current=stalled?700:(moving?160:10)+(moving?540:690)*load;
  return {speed,stalled,ohms:5000/Math.min(current,10+690/copper)};
}

// A nominal GL5528 curve. Individual sensors have a wide sensitivity spread.
export function lightOhms(lux:number) {
  return lux<=0?1e6:Math.min(1e6,12000*(10/lux)**.7);
}

export function stampPart(key:string,kind:PowerPart,layout:Layout,controls:Controls,charge:Charge,dt:number,
  connect:(a:string,b:string)=>void,supply:(a:string,b:string,v:number)=>void,add:(e:Element)=>void) {
  const p=layout.parts[key];
  if(kind==='lBridge'||kind==='tbBridge'){
    p.holes?.forEach((hole,i)=>connect(pin(key,terminals[kind][i]),net(hole)));
    return stampBridge(kind,key,p,controls,connect,supply,add);
  }
  const [a,b,c,d,common,no]=(p.holes??terminals[kind].map(id=>pin(key,id))).map(net);
  const load=(a:string,b:string,ohms:number,suffix='')=>add({key:key+suffix,a,b,kind:'load',ohms,knee:0});
  if(kind==='waterPump'){
    // Approximate steady-state load for the 5–12 V pump, 200 mA at 5 V.
    load(a,b,25);
  } else if(kind==='ttMotor'||kind==='conveyor'){
    // Winding and back EMF, 6 V / 1.5 A at stall, 200 rpm nominal.
    const hot=charge[key+':burned']===1;
    const resistance=4*(1+.00393*((charge[key+':temperature']??layout.physics?.room?.temperature??25)-25));
    // Backward Euler winding inductance; the previous current is in amperes.
    const reactance=.0008/Math.max(dt,1e-7);
    add({key,a,b,ohms:hot?1e9:resistance+reactance,
      knee:hot?0:.0268*(charge[key+':rpm']??0)-reactance*(charge[key+':amps']??0),kind:'load'});
  } else if(kind==='driver'){
    const pins=terminals.driver.map(id=>pin(key,id));
    for(const i of [0,1,4,5])load(pins[i],d,12000,':in'+i);
    // Red D1 with the 102 (1 kΩ) R5 shown on this module.
    add({key,a:c,b:d,kind:'diode',ohms:1000,knee:1.85});
    if(!controls[key])return;
    // HTCSemi L9110S. Equivalent high/low drops of 1.4/0.45 V at 750 mA.
    // PWM is averaged over a mechanical timestep.
    for(let i=0;i<4;i++){
      const duty=controls[key+':out'+i]??0;
      add({key:key+':out'+i,a:pins[i+6],b:duty?c:d,kind:'load',
        ohms:duty?1.87:.60,knee:duty>0&&duty<1?(duty-1)*controls[key+':rail']:0});
    }
  } else if(isHolder(kind)) {
    const count=holderSlots[kind];
    // Nominal series cells with 50 milliohms per cell including contacts.
    const remaining=Math.max(0,Math.min(capacityOf(p),charge[key+':mah']??initialCapacity(p)));
    const fraction=Math.min(1,remaining/capacityOf(p));
    if(installedCells(kind,p)===count&&!charge[key+':burned']){
      const resistance=count*cellResistance(p,fraction);
      if(remaining>0)add({key,a,b,kind:'cell',ohms:resistance,knee:cellVoltage(fraction)*count-(charge[key+':sag']??0)});
      else add({key:key+':recover',a,b,kind:'diode',ohms:resistance,knee:3*count});
    }
  } else if(kind==='ldr') {
    const light=roomLux(layout.physics);
    const lux=light===undefined?p.lux??100:charge[key+':lux']??light;
    add({key,a,b,kind:'resistor',ohms:lightOhms(lux),knee:0});
  } else if(kind==='diode') {
    const {ohms,knee}=diodeProfiles[p.diode??'1N5822'];
    add({key,a,b,kind,ohms,knee});
    // Reverse avalanche starts at the profile limit as an educational proxy.
    add({key:key+':reverse',a:b,b:a,kind,ohms:Math.max(.5,ohms*5),knee:diodeProfiles[p.diode??'1N5822'].reverse});
  } else if(kind==='capacitor') {
    // Backward Euler companion model: i = C (Vnew - Vold) / dt.
    const uf=(p.uf??1)*(layout.physics?.variation?1+.2*spread(key):1);
    add({key,a,b,kind,ohms:capacitorEsr+dt/(uf*1e-6),knee:charge[key]??0});
    load(a,b,Math.max(10000,1e9/uf),':leakage');
  } else if(kind==='boost') {
    connect(b,d);
    // The inductor and Schottky rectifier still pass current with the
    // switch off. The feedback divider bleeds an otherwise open output.
    add({key:key+':bypass',kind:'diode',a,b:c,ohms:.12,knee:.36});
    load(c,d,47000,':divider');
    load(a,b,1/(1/3300+(controls[key+':load']??0)));
    if(controls[key]>0&&!charge[key+':hot'])supply(c,d,controls[key]);
  } else if(kind==='buck') {
    connect(b,d);
    // Reflect load plus conversion losses to the input.
    load(a,b,1/(1/1500+(controls[key+':load']??0)));
    load(c,d,100000,':meter');
    if(controls[key]>0&&!charge[key+':hot']) supply(c,d,controls[key]);
  } else {
    // The control side shares no conductor with the changeover contacts.
    const coil=p.coil??5;
    load(c,b,controls[key]?(coil===5?70:400):coil*500);
    load(a,p.activeLow?c:b,10000,':bias');
    const contact=charge[key+':contact']??controls[key];
    if(layout.physics?.bounce)add({key:key+':switch',a:common,b:contact?no:d,kind:'resistor',ohms:.06,knee:0});
    else connect(common,contact?no:d);
  }
}

export function readPart(key:string,kind:PowerPart,layout:Layout,fault:string,
  potential:(id:string)=>number,current:(id:string)=>number,delivered:(id:string)=>number,
  next:Controls,logic:(input:string,ground:string)=>number|undefined):PowerReading {
  const p=layout.parts[key];
  const [a,b,c,d]=(p.holes??terminals[kind].map(id=>pin(key,id))).map(net);
  const diff=(x:string,y:string)=>fault?0:potential(x)-potential(y);
  const v=diff(a,b);
  const ma=current(key);
  const reading:PowerReading={key,kind,volts:v,ma,issue:''};
  if(kind==='lBridge'||kind==='tbBridge'){readBridge(kind,reading,p,next,diff,logic,current);return reading;}
  if(kind==='waterPump'){
    reading.issue=v<-.1?'Reversed pump leads':v>12.0001?'Above 12 V pump rating':v>.1&&v<4.9999?'Pump needs 5–12 V':'';
    reading.enabled=!fault&&!reading.issue&&v>=4.9999&&ma>0;
  } else if(kind==='ttMotor'||kind==='conveyor'){
    reading.issue=Math.abs(v)>6.01?'Above 6 V motor rating':'';
  } else if(kind==='driver'){
    const rail=diff(c,d);
    const on=rail>=2.5&&rail<=12;
    reading.volts=rail;
    reading.power=on;
    reading.indicatorMa=on?Math.max(0,ma):0;
    reading.issue=rail<-.1?'Reversed supply':!on?'Check VCC and GND · 2.5–12 V':'';
    next[key]=Number(on);
    reading.channels=[];
    const pins=terminals.driver.map(id=>pin(key,id));
    for(const [index,ia,ib] of [[0,b,a],[2,pins[4],pins[5]]] as const){
      const level=(id:string)=>{
        const duty=logic(id,d);
        if(duty!==undefined)return duty;
        const value=diff(id,d);
        return value>=2.5&&value<=9?1:value>=-.3&&value<=.7?0:NaN;
      };
      const delta=level(ia)-level(ib);
      if(on&&!Number.isFinite(delta))reading.issue='Check control levels and common GND';
      const drive=on&&Number.isFinite(delta)?delta:0;
      reading.channels.push(drive);
      for(const side of [0,1]){
        const id=key+':out'+(index+side);
        const duty=next[id]=Math.max(0,side?-drive:drive);
        if(duty>0&&duty<1)next[key+':rail']=Math.round(rail*1000)/1000;
        const output=current(id);
        if(duty)reading.ma-=output;
        if(Math.abs(output)>800)reading.issue='Channel '+(index?'B':'A')+' above 800 mA continuous';
      }
    }
  } else if(isHolder(kind)) {
    const slots=holderSlots[kind];
    reading.enabled=installedCells(kind,p)===slots;
    reading.ma=-ma-current(key+':recover');
    if(reading.enabled) {
      if(v<-.05)reading.issue='Reverse polarity';
      else if(v>4.21*slots)reading.issue='Overvoltage on battery';
      else if(-reading.ma>capacityOf(p))reading.issue='Excess charging current';
      else if(reading.ma<-.01)reading.issue='Charging';
    }
    else reading.issue='Open circuit · missing cells';
  } else if(kind==='ldr') reading.ohms=lightOhms(p.lux??100);
  else if(kind==='diode') {
    reading.ma-=current(key+':reverse');
    reading.enabled=ma>.001;
    const {amps,reverse}=diodeProfiles[p.diode??'1N5822'];
    reading.issue=v < -reverse?'Reverse rating exceeded':ma>amps*1000?'Over '+amps+' A rating':'';
  } else if(kind==='capacitor') {
    reading.leak=Math.abs(current(key+':leakage'));
    reading.issue=v<-.05?'Reversed polarity':v>(p.rating??160)?'Over '+(p.rating??160)+' V rating':'';
  } else if(kind==='boost') {
    const set=p.setpoint??boostSpec.initial;
    const output=diff(c,d);
    const bypass=Math.max(0,current(key+':bypass'));
    const load=Math.max(0,delivered(c)+bypass);
    const valid=v>=boostSpec.min-1e-6&&v<=boostSpec.maxInput;
    // Averaged 33 µH / 400 kHz boost stage. The 4 A switch rating limits
    // peak inductor current, so allowable output current falls with gain.
    const duty=Math.max(0,1-v/set);
    const efficiency=.91-.09*duty;
    const peakRipple=v*duty/(33e-6*400000);
    const watts=valid?v*efficiency*(4-peakRipple/2):0;
    const conductance=output>.001?load/(1000*output):0;
    const target=conductance?Math.min(set,Math.sqrt(watts/conductance)):set;
    const shorted=v>.5&&output<.001&&bypass>0;
    const on=valid&&!shorted&&set>v&&target>v-.36;
    next[key]=on?Math.round(target*1000)/1000:0;
    next[key+':load']=on?Math.round(Math.min(watts,conductance*target*target)*1e6/(efficiency*v*v))/1e6:0;
    reading.enabled=on;
    reading.output=output;
    reading.ma=load;
    reading.inputMa=ma+bypass;
    if(on)reading.efficiency=efficiency;
    reading.issue=v<-.1?'Reversed input':v>boostSpec.maxInput?'Input over 32 V':
      shorted?'Short circuit · output diode conducting':bypass>4000?'Overload · diode bypasses switch limit':
      !valid?'Needs 5–32 V to boost':set<=v?'Step-up only · output follows input through diode':
      target<set?'Switch current limit · 4 A peak':'';
  } else if(kind==='buck') {
    const on=v>=4.5 && v<=40;
    const output=diff(c,d);
    const set=p.setpoint??5;
    const limit=Math.max(0,v-1.5);
    // Estimate the load from the previous voltage pass. Clamp the regulated
    // output under overload instead of delivering unlimited current.
    const target=Math.min(set,limit);
    const demand=output>0?delivered(c)*target/output:0;
    const limited=demand>3000;
    next[key]=on?Math.round(target*(limited?3000/demand:1)*1e5)/1e5:0;
    reading.enabled=on;
    reading.output=output;
    reading.ma=on?delivered(c):0;
    reading.efficiency=Math.max(.62,.91-.12*Math.exp(-Math.max(0,reading.ma)/130)-.045*(1-output/Math.max(1,v))**2-.06*(reading.ma/3000)**2);
    next[key+':load']=on?Math.round(Math.max(0,output*reading.ma/(1000*reading.efficiency*v*v))*1e6)/1e6:0;
    if(on) reading.meter=p.showInput?v:output;
    reading.issue=v<-.1?'Reversed input':v>40?'Input over 40 V':!on?'Needs at least 4.5 V':
      limited?'Current limited · 3 A':set>limit?'Limited by input voltage':'';
  } else {
    const supply=diff(c,b);
    const coil=p.coil??5;
    const valid=supply>=coil*.9 && supply<=coil*1.1;
    reading.power=valid;
    const drive=p.activeLow?v<=.8:v>=2.5;
    const invalid=v<-.3 || v>supply+.3;
    reading.enabled=valid && !invalid && drive;
    next[key]=Number(reading.enabled);
    reading.signal=v;
    reading.volts=supply;
    reading.issue=supply<-.1?'Reversed supply':supply>coil*1.1?'Overvoltage':!valid?'Check '+coil+' V and GND':
      invalid?'IN outside supply rails':'';
  }
  if(fault) {
    reading.enabled=false;
    reading.issue='Circuit fault';
    reading.volts=reading.ma=0;
    reading.meter=undefined;
  }
  return reading;
}

// Net motor torque is proportional to winding current minus friction and
// opposing load. Static friction cannot push a stopped shaft into reverse.
export function advanceMotor(reading:PowerReading,charge:Charge,dt:number,load:number,wheel:boolean,room=25) {
  const old=charge[reading.key+':rpm']??0;
  const temp=charge[reading.key+':temperature']??room;
  reading.temperature=motorThermal(temp,reading.ma/1000,4*(1+.00393*(temp-25)),dt,room);
  reading.torque=.09*reading.ma/1000;
  const burned=charge[reading.key+':burned']===1||reading.temperature>=150;
  if(burned)reading.issue='Winding failed from overheating';
  else if(reading.temperature>=100)reading.issue='Motor overheating';
  reading.stalled=load>=99&&Math.abs(old)<1&&Math.abs(reading.ma)>100;
  if(reading.stalled&&!reading.issue)reading.issue='Stalled';
  const torqueConstant=.09;
  const inertia=torqueConstant*60/(2*Math.PI*(wheel?750:1350));
  const gain=dt*torqueConstant/inertia*60/(2*Math.PI);
  // Friction helps stop a reversing rotor, then opposes the new direction.
  const amps=reading.ma/1000;
  const drag=.16+1.34*Math.max(0,Math.min(1,load/100));
  const braking=old*amps<0;
  const stop=braking?Math.abs(old)/(Math.abs(amps)+drag):Infinity;
  const free=old+gain*amps;
  const rpm=gain>=stop?Math.sign(amps)*(gain-stop)*Math.max(0,Math.abs(amps)-drag):
    Math.sign(free)*Math.max(0,Math.abs(free)-gain*drag);
  reading.rpm=Math.abs(rpm)<.01?0:rpm;
  if(!reading.issue&&!reading.rpm&&Math.abs(reading.ma)>165)reading.issue='Stalled';
  return reading.rpm;
}
