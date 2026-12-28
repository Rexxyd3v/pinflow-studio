import {pinLoads,outputRating} from '../../electronics/electronics.ts';
import {pin,type Point} from '../../circuit/bench.ts';
import {headerPins,type HeaderKind} from './espPins.ts';
import type {Controls,Element} from '../../electronics/powerParts.ts';

// Shared carrier model. Regulator dropout, idle loads, weak pulls and GPIO
// source impedances use lumped DC approximations. Thermal state is advanced by solveDC.
export function stampEsp(key:string,kind:HeaderKind,p:Point,pressed:ReadonlySet<string>,controls:Controls,
  connect:(a:string,b:string)=>void,supply:(a:string,b:string,v:number)=>void,add:(b:Element)=>void,averaged:Map<string,number>=new Map(),hot=false) {
  const pins=headerPins(kind).map((s,i)=>{
    const id=pin(key,s.id);
    if(p.holes) connect(id,p.holes[i]);
    return {...s,id,hole:p.holes?.[i]};
  });
  const id=(name:string)=>pins.find(s=>s.name===name)!.id;
  const nano=kind==='nano',wifi=kind==='nodeWifi';
  const cam=kind==='espCam';
  const ground=id('GND1'),rail=id(nano?'5V':'3V3'),vin=id(kind==='nodeMcu'||kind==='wroomU'||cam?'5V':'VIN');
  const enable=cam?key+':EN':id(nano?'RST1':'EN'),reset=wifi?id('RST'):enable;
  const boot=cam?id('D0'):wifi?id('D3'):kind==='wroomU'?id('IO0'):kind==='nodeMcu'?id('P0'):key+':IO0';
  const drive=(a:string,b:string,ohms:number,suffix:string,kind:Element['kind']='resistor')=>
    add({key:key+':'+suffix,a,b,kind,ohms,knee:0});
  for(const s of pins) if(s.name.startsWith('GND') && s.id!==ground) connect(s.id,ground);
  if(nano) {
    connect(id('RST2'),reset);
    for(const [contact,net] of Object.entries({MISO:'D12',MOSI:'D11',SCK:'D13',GND:'GND1','5V':'5V',RST:'RST1'}))
      connect(pin(key,'NANO ICSP '+contact),id(net));
    if(p.usb!==false || controls[key+':reg']&&!hot) supply(rail,ground,5);
    if(!hot&&(p.usb!==false || controls[key])) supply(id('3V3'),ground,3.3);
    add({key:key+':aux',a:id('D13'),b:ground,kind:'diode',ohms:1000,knee:1.9});
  } else {
    if(cam)connect(id('VCC'),rail);
    if(p.usb!==false) supply(vin,ground,5);
    if(!hot&&(p.usb!==false || controls[key+':reg'])) supply(rail,ground,3.3);
    drive(boot,rail,10000,'strap');
    if(pressed.has(key+':Boot')) connect(boot,ground);
    const io2=pins.find(s=>s.gpio===2)!.id;
    if(kind==='espDev'||kind==='wroomU') drive(io2,ground,10000,'strap2');
    // DevKitC V4 has a red indicator on the 5 V input, independent of GPIO2 and EN.
    if(kind==='wroomU') add({key:key+':aux',a:vin,b:ground,kind:'diode',ohms:1000,knee:1.9});
    if(wifi) {
      connect(rail,id('3V3B'));connect(rail,id('3V3C'));
      drive(reset,rail,10000,'rst');
      drive(io2,rail,10000,'strap2');
      drive(id('D8'),ground,10000,'strap15');
      // A0 input resistance seen through the 220k/100k divider.
      drive(id('A0'),ground,320000,'divider');
      add({key:key+':aux',a:rail,b:id('D0'),kind:'diode',ohms:1000,knee:2.6});
    }
    if(cam){
      // The onboard red LED is active-low on internal GPIO33, not a header pin.
      if(controls[key]&&p.gpio?.[33]==='low')
        add({key:key+':aux',a:rail,b:ground,kind:'diode',ohms:1000,knee:1.9});
      drive(id('D4'),ground,10000,'flashGate');
      if(controls[key+':light'])drive(vin,ground,55,'flashLoad','load');
    }else if(kind!=='wroomU') add({key:key+':blue',a:wifi?rail:io2,b:wifi?io2:ground,kind:'diode',ohms:1000,knee:2.6});
  }
  drive(vin,ground,1/(.0001+(controls[key+':vinLoad']??0)),'input','load');
  drive(rail,ground,nano?250:cam?35:100,'cpu','load');
  drive(enable,rail,10000,'reset');
  if(pressed.has(key+':Reset')) connect(reset,ground);
  for(const s of pins) {
    if(s.gpio===undefined || s.flash || s.inputOnly || !controls[key]) continue;
    const mode=p.gpio?.[s.gpio];
    if(mode){
      const duty=averaged.get(s.id);
      if(duty!==undefined&&['high','low'].includes(mode)){
        add({key:key+':io'+s.gpio,a:s.id,b:rail,ohms:25,knee:(duty-1)*(nano?5:3.3),kind:'resistor'});
      }else drive(s.id,mode==='high'||mode==='up'?rail:ground,mode==='up'||mode==='down'?(nano?30000:45000):25,'io'+s.gpio);
    }
  }
  return {key,kind,pins,rail,ground,enable,reset,boot,vin};
}

export function readEsp(board:ReturnType<typeof stampEsp>,fault:string,next:Controls,
  potential:(id:string)=>number,current:(key:string)=>number,referenced:(a:string,b:string)=>boolean,delivered:(id:string)=>number=()=>0) {
  const {key,kind,pins,rail,ground,enable,reset,boot,vin}=board;
  const nano=kind==='nano',wifi=kind==='nodeWifi';
  const voltage=(id:string)=>fault?0:potential(id)-potential(ground);
  const volts=voltage(rail),input=voltage(vin);
  const maxInput=nano?12:5.5,maxRail=nano?5.5:3.6;
  next[key+':reg']=Number(input>=(nano?7:4.5) && input<=maxInput);
  next[key+':vinLoad']=next[key+':reg']?
    Math.round(Math.max(0,delivered(rail))*1000/Math.max(1,input))/1e6:0;
  const power=volts>=(nano?2.7:3) && volts<=maxRail && input>=-.1 && input<=maxInput;
  const enabled=power && voltage(enable)>=.75*volts && voltage(reset)>=.75*volts;
  next[key]=Number(enabled);
  const bootLow=!nano && power && voltage(boot)<=.25*volts;
  const cam=kind==='espCam';
  if(cam)next[key+':light']=Number(enabled&&input>=4.5&&voltage(pins.find(s=>s.gpio===4)!.id)>2);
  const io2=cam?!!next[key+':light']:kind!=='wroomU' && power && current(key+':blue')>.01;
  const aux=(kind==='wroomU'?!fault:cam?enabled:power) && current(key+':aux')>.01;
  const contacts=pins.map(s=>{
    const v=!fault && (referenced(s.id,ground)||referenced(s.id,rail)||s.id===vin)?voltage(s.id):undefined;
    const ma=Math.abs(current(key+':io'+s.gpio));
    const issue=v!==undefined && (s.gpio!==undefined || s.id===enable || s.id===reset) && (v<-.3||v>volts+.301)
      ?s.name+' · '+v.toFixed(2)+' V outside GPIO range':ma>outputRating(kind)?s.name+' · output overload':'';
    const logic=v===undefined?'Floating':!power||issue?'—':v>=volts*(nano?.6:.75)?'HIGH':v<=volts*(nano?.3:.25)?'LOW':'Undefined';
    return {...s,v,ma,logic,issue};
  });
  const strapFault=wifi && enabled && (contacts.find(c=>c.gpio===2)?.logic!=='HIGH' || contacts.find(c=>c.gpio===15)?.logic!=='LOW');
  const usage=pinLoads(pins.filter(p=>p.gpio!==undefined).map(p=>-current(key+':io'+p.gpio)),kind);
  const issue=fault?'Supply fault':input<-.1||volts<-.1?'Reversed supply':input>maxInput?'VIN overvoltage':
    volts>maxRail?(nano?'5 V':'3V3')+' overvoltage':usage.overload?'GPIO current overload':contacts.find(c=>c.issue)?.issue ||
    (!power?(input>.1||volts>.1?'Brownout · low supply':'No supply') : !enabled?(reset===enable&&!nano?'Reset · EN low':'Reset held'):nano&&volts<4.5?'Low supply · 16 MHz operation is unreliable':'');
  return {key,kind,contacts,volts,input,power,enabled,bootLow,strapFault,issue,io2,aux,currentMA:usage.total};
}
export type EspReading=ReturnType<typeof readEsp>;
