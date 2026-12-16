import {pin,type Point} from './bench.ts';
import {espPins,type EspKind} from './espPins.ts';
import type {Controls,Element} from './powerParts.ts';

// A quasi-static WROOM carrier model. Use the ESP32 datasheet's input
// thresholds and typical 45k pulls. The 100 ohm quiescent load, 25 ohm
// output driver and regulator headroom are lumped bench approximations.
export function stampEsp(key:string,kind:EspKind,p:Point,pressed:ReadonlySet<string>,controls:Controls,
  connect:(a:string,b:string)=>void,supply:(a:string,b:string,v:number)=>void,add:(b:Element)=>void) {
  const pins=espPins(kind).map((s,i)=>{
    const id=pin(key,s.id);
    if(p.holes) connect(id,p.holes[i]);
    return {...s,id,hole:p.holes?.[i]};
  });
  const id=(name:string)=>pins.find(s=>s.name===name)!.id;
  const ground=id('GND1'),rail=id('3V3'),vin=id(kind==='espDev'?'VIN':'5V'),enable=id('EN');
  const boot=kind==='nodeMcu'?id('P0'):key+':IO0';
  const drive=(a:string,b:string,ohms:number,suffix:string,kind:Element['kind']='resistor')=>
    add({key:key+':'+suffix,a,b,kind,ohms,knee:0});
  for(const s of pins) if(s.name.startsWith('GND') && s.id!==ground) connect(s.id,ground);
  if(p.usb!==false) supply(vin,ground,5);
  if(p.usb!==false || controls[key+':reg']) supply(rail,ground,3.3);
  drive(vin,ground,10000,'input','load');
  drive(rail,ground,100,'cpu','load');
  drive(enable,rail,10000,'reset');
  drive(boot,rail,10000,'strap');
  if(pressed.has(key+':Reset')) connect(enable,ground);
  if(pressed.has(key+':Boot')) connect(boot,ground);
  const io2=pins.find(s=>s.gpio===2)!.id;
  if(kind==='espDev') drive(io2,ground,10000,'strap2');
  add({key:key+':blue',a:io2,b:ground,kind:'diode',ohms:1000,knee:2.6});
  for(const s of pins) {
    if(s.gpio===undefined || s.inputOnly || !controls[key]) continue;
    const mode=p.gpio?.[s.gpio];
    if(mode) drive(s.id,mode==='high'||mode==='up'?rail:ground,mode==='up'||mode==='down'?45000:25,'io'+s.gpio);
  }
  return {key,kind,pins,rail,ground,enable,boot,vin};
}

export function readEsp(board:ReturnType<typeof stampEsp>,fault:string,next:Controls,
  potential:(id:string)=>number,current:(key:string)=>number,referenced:(a:string,b:string)=>boolean) {
  const {key,kind,pins,rail,ground,enable,boot,vin}=board;
  const voltage=(id:string)=>fault?0:potential(id)-potential(ground);
  const volts=voltage(rail),input=voltage(vin);
  const validInput=input>=4.5 && input<=5.5;
  next[key+':reg']=Number(validInput);
  const power=volts>=3 && volts<=3.6 && input>=-.1 && input<=5.5;
  const enabled=power && voltage(enable)>=.75*volts;
  next[key]=Number(enabled);
  const bootLow=power && voltage(boot)<=.25*volts;
  const io2=current(key+':blue')>.01;
  const contacts=pins.map(s=>{
    const v=!fault && (referenced(s.id,ground)||referenced(s.id,rail)||s.id===vin)?voltage(s.id):undefined;
    const ma=Math.abs(current(key+':io'+s.gpio));
    const issue=v!==undefined && (s.gpio!==undefined || s.name==='EN') && (v<-.3||v>volts+.301)
      ?s.name+' · '+v.toFixed(2)+' V outside GPIO range':ma>40?s.name+' · output overload':'';
    const logic=v===undefined?'Floating':!power||issue?'—':v>=volts*.75?'HIGH':v<=volts*.25?'LOW':'Undefined';
    return {...s,v,ma,logic,issue};
  });
  const issue=fault?'Supply fault':input<-.1||volts<-.1?'Reversed supply':input>5.5?'5 V input overvoltage':
    volts>3.6?'3V3 overvoltage':contacts.find(c=>c.issue)?.issue ||
    (!power?(input>.1||volts>.1?'Low supply':'No supply') : !enabled?'Reset · EN low':'');
  return {key,kind,contacts,volts,input,power,enabled,bootLow,issue,io2};
}
export type EspReading=ReturnType<typeof readEsp>;
