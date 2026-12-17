import {diodeProfiles} from './componentValues.ts';
import {installedCells,holderSlots,isHolder,kindOf,net,pin,terminals,type Layout,type PowerPart} from './bench.ts';

export type Charge=Readonly<Record<string,number>>;
export type Controls=Record<string,number>;
export type Element={key:string;a:string;b:string;kind:'resistor'|'diode'|'capacitor'|'cell'|'load';ohms:number;knee:number};
export type PowerReading={key:string;kind:PowerPart;volts:number;ma:number;issue:string;
  remainingMah?:number;ohms?:number;output?:number;enabled?:boolean;power?:boolean;signal?:number;meter?:number};
export const stepSeconds=.02;
// Educational lumped parameters. Charge holds the previous accepted time step.
export const capacitorEsr=.35;
export const capacityOf=(p:{capacityMah?:number})=>p.capacityMah??2500;
export function motorModel(volts:number,percent:number,moving:boolean){
  const load=Math.min(1,Math.max(0,percent/100));
  const speed=Math.max(0,Math.min(1.2,volts/5)-load);
  const stalled=load>0&&speed===0;
  const current=stalled?700:(moving?160:10)+(moving?540:690)*load;
  return {speed,stalled,ohms:5000/current};
}

// A nominal GL5528 curve. Individual sensors have a wide sensitivity spread.
export function lightOhms(lux:number) {
  return lux<=0?1e6:Math.min(1e6,12000*(10/lux)**.7);
}

export function stampPart(key:string,kind:PowerPart,layout:Layout,controls:Controls,charge:Charge,dt:number,
  connect:(a:string,b:string)=>void,supply:(a:string,b:string,v:number)=>void,add:(e:Element)=>void) {
  const p=layout.parts[key];
  const [a,b,c,d,common,no]=(p.holes??terminals[kind].map(id=>pin(key,id))).map(net);
  const load=(a:string,b:string,ohms:number,suffix='')=>add({key:key+suffix,a,b,kind:'load',ohms,knee:0});
  if(isHolder(kind)) {
    const count=holderSlots[kind];
    // Nominal series cells with 50 milliohms per cell including contacts.
    const remaining=charge[key+':mah']??capacityOf(p);
    const fraction=Math.min(1,remaining/capacityOf(p));
    if(installedCells(kind,p)===count&&remaining>0)
      add({key,a,b,kind:'cell',ohms:.05*count,knee:(3+.7*fraction)*count});
  } else if(kind==='ldr') {
    add({key,a,b,kind:'resistor',ohms:lightOhms(p.lux??100),knee:0});
  } else if(kind==='diode') {
    const {ohms,knee}=diodeProfiles[p.diode??'1N5822'];
    add({key,a,b,kind,ohms,knee});
  } else if(kind==='capacitor') {
    // Backward Euler companion model: i = C (Vnew - Vold) / dt.
    add({key,a,b,kind,ohms:capacitorEsr+dt/((p.uf??1)*1e-6),knee:charge[key]??0});
    load(a,b,1e8,':leakage');
  } else if(kind==='buck') {
    connect(b,d);
    // Reflect the previous pass's load back to the supply at an assumed 85% efficiency.
    load(a,b,1/(1/1500+(controls[key+':load']??0)));
    load(c,d,100000,':meter');
    if(controls[key]>0) supply(c,d,controls[key]);
  } else {
    // The control side shares no conductor with the changeover contacts.
    const coil=p.coil??5;
    load(c,b,controls[key]?(coil===5?70:400):coil*500);
    load(a,p.activeLow?c:b,10000,':bias');
    const contact=charge[key+':contact']??controls[key];
    connect(common,contact?no:d);
  }
}

export function readPart(key:string,kind:PowerPart,layout:Layout,fault:string,
  potential:(id:string)=>number,current:(id:string)=>number,delivered:(id:string)=>number,
  next:Controls):PowerReading {
  const p=layout.parts[key];
  const [a,b,c,d]=(p.holes??terminals[kind].map(id=>pin(key,id))).map(net);
  const diff=(x:string,y:string)=>fault?0:potential(x)-potential(y);
  const v=diff(a,b);
  const ma=current(key);
  const reading:PowerReading={key,kind,volts:v,ma,issue:''};
  if(isHolder(kind)) {
    const slots=holderSlots[kind];
    reading.enabled=installedCells(kind,p)===slots;
    if(reading.enabled) {
      reading.ma=-ma;
      if(ma>1)reading.issue='Reverse current into battery';
    }
    else reading.issue='Open circuit · missing cells';
  } else if(kind==='ldr') reading.ohms=lightOhms(p.lux??100);
  else if(kind==='diode') {
    reading.enabled=ma>.001;
    const {amps,reverse}=diodeProfiles[p.diode??'1N5822'];
    reading.issue=v < -reverse?'Reverse rating exceeded':ma>amps*1000?'Over '+amps+' A rating':'';
  } else if(kind==='capacitor') {
    reading.issue=v<-.05?'Reversed polarity':v>(p.rating??160)?'Over '+(p.rating??160)+' V rating':'';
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
    next[key+':load']=on?Math.round(Math.max(0,output*reading.ma/(850*v*v))*1e6)/1e6:0;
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
