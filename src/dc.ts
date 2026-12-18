import {wireRoutes} from './i2c.ts';
import {avrPin,signals,serialRoutes,type BoardDrive} from './boardSignals.ts';
import {stampEsp,readEsp} from './espCircuit.ts';
import {isCarrier,headerPins,type GpioMode} from './espPins.ts';
import {defaultOhms,ledLimits,ledProfile} from './componentValues.ts';
import type {DigitalWiring} from './digital.ts';
import type {LcdBus,LcdFrames,EspI2c} from './lcd.ts';
import {advanceMotor,capacityOf,capacitorEsr,motorModel,stampPart,readPart,stepSeconds,type Controls,type Charge,type Element,type PowerReading} from './powerParts.ts';
import { isHolder,isPowerPart,trimmerPins,buzzerPins,kindOf, net, pin, rgbChannels, type Layout } from './bench.ts';

// Piecewise-linear LED profiles. Bench faults are simulated
// open circuits, not estimates of junction temperature or failure time.
export type Reading={key:string;volts:number;ma:number;state:'Off'|'On'|'Reversed'|'Bypassed'|'Burned out';source?:string;part?:string;channel?:typeof rgbChannels[number]};
type Branch={key:string;a:string;b:string;kind:Element['kind']|'activeBuzzer'|'passiveBuzzer'|'led'|'resistor'|'lcd'|'servo'|'sonar';ohms:number;knee:number;part?:string;channel?:typeof rgbChannels[number]};

export type AvrTarget={key:string;firmware:boolean;pullups?:number};
export function solveDC(layout:Layout,outputs=0,driven=outputs,failed:ReadonlySet<string>=new Set(),frames:LcdFrames={},pressed:ReadonlySet<string>=new Set(),distances:Readonly<Record<string,number|null>>={},charge:Charge={},dt=stepSeconds,i2c?:EspI2c,avr?:AvrTarget,boards?:readonly BoardDrive[],pwm?:Record<number,number>) {
  if(boards){
    const parts={...layout.parts};
    for(const b of boards)if(b.esp&&parts[b.key])parts[b.key]={...parts[b.key],gpio:b.esp.gpio};
    layout={...layout,parts};
  }
  // Resolve switched contacts and voltage-dependent supplies without advancing time
  // between iterations. A disconnected or unpowered converter starts high impedance.
  let controls:Controls={};
  for(let pass=0;;pass++) {
    const next:Controls={};
    const result=solvePass(layout,outputs,driven,failed,frames,pressed,distances,charge,dt,controls,next,pass>=10,i2c,avr,boards,pwm);
    if(result.fault || Object.keys(next).every(k=>next[k]===(controls[k]??0))) return result;
    controls=next;
  }
}

function solvePass(layout:Layout,outputs:number,driven:number,failed:ReadonlySet<string>,frames:LcdFrames,
  pressed:ReadonlySet<string>,distances:Readonly<Record<string,number|null>>,charge:Charge,dt:number,
  controls:Controls,next:Controls,unstable:boolean,i2c?:EspI2c,avr?:AvrTarget,boards?:readonly BoardDrive[],pwm?:Record<number,number>) {
  // Ideal wires and voltage sources constrain voltage differences. Floating
  // boards retain separate references until a wire joins them.
  const parent=new Map<string,{id:string;v:number}>();
  function root(id:string):{id:string;v:number} {
    const link=parent.get(id);
    if(!link) return {id,v:0};
    const p=root(link.id);
    const r={id:p.id,v:link.v+p.v};
    parent.set(id,r);
    return r;
  }
  let fault=unstable?'Unstable circuit feedback':'';
  function join(a:string,b:string,difference=0) {
    const x=root(net(a)),y=root(net(b));
    const delta=difference-x.v+y.v;
    if(x.id!==y.id) parent.set(x.id,{id:y.id,v:delta});
    else if(Math.abs(delta)>1e-7) fault='Short circuit · '+a+' / '+b;
  }
  const sources:string[]=[];
  const links=new Map<string,Set<string>>();
  function link(a:string,b:string) {
    if(!links.has(a)) links.set(a,new Set());
    links.get(a)!.add(b);
  }
  function connect(a:string,b:string) {
    join(a,b);
    link(net(a),net(b));
    link(net(b),net(a));
  }
  const branches:Branch[]=[];
  const pots:{key:string;w:string;percent:number}[]=[];
  const target=avr?.key??(i2c||boards?undefined:Object.keys(layout.parts).find(k=>!layout.parts[k].hidden && ['uno','nano'].includes(kindOf(k))));
  const controllers:string[]=[];
  const espBoards:ReturnType<typeof stampEsp>[]=[];
  const groundPins=['GND','GND 1','GND 2'];
  for(const [key,p] of Object.entries(layout.parts)) {
    if(p.hidden) continue;
    const kind=kindOf(key);
    const drive=boards?.find(b=>b.key===key);
    const selected=boards?!!drive:key===target;
    const mask=drive?.driven??driven,high=drive?.outputs??outputs;
    if(key===target && (kind==='uno'||kind==='nano')) controllers.push(key);
    if(kind==='uno') {
      const gnd=pin(key,'GND');
      connect(pin(key,'SDA'),pin(key,'A4'));
      connect(pin(key,'SCL'),pin(key,'A5'));
      function supply(id:string,v:number) {
        const name=pin(key,id);
        join(name,gnd,v);
        if(v>0) sources.push(name);
      }
      for(const ground of groundPins.slice(1)) connect(pin(key,ground),gnd);
      supply('5V',5);supply('3V3',3.3);
      if(selected) {
        for(let i=0;i<20;i++){
          const id=i<14?'D'+i:'A'+(i-14);
          if(mask&(1<<i))supply(id,high&(1<<i)?5:0);
          else if((drive?.pullups??0)&(1<<i))branches.push({a:pin(key,id),b:pin(key,'5V'),kind:'resistor',key:key+':pull'+i,ohms:30000,knee:0});
        }
      }
    } else if(isCarrier(kind)) {
      let state=p;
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
        join(a,b,v);
        sources.push(a);
      },element=>branches.push(element)));
    } else if(isPowerPart(kind)) {
      stampPart(key,kind,layout,controls,charge,dt,connect,(a,b,v)=>{
        join(a,b,v);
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
    } else if(kind==='button') {
      const [a1,a2,b1,b2]=p.holes??['A1','A2','B1','B2'].map(name=>pin(key,'SW '+name));
      connect(a1,a2);
      connect(b1,b2);
      if(pressed.has(key)) connect(a1,b1);
    } else if(kind==='activeBuzzer'||kind==='passiveBuzzer') {
      const [a,b]=(p.holes??buzzerPins(key)).map(net);
      // Nominal active load at 5 V and winding resistance of the passive part.
      branches.push({key,a,b,kind,knee:0,ohms:kind==='activeBuzzer'?5000/30:40});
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
      const motor=motorModel(charge[key+':supply']??5,active?p.loadPercent??0:0,!!charge[key+':moving']);
      branches.push({key,a:pin(key,'SERVO VCC'),b:pin(key,'SERVO GND'),kind,knee:0,ohms:motor.ohms});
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
  for(const {a,b} of layout.wires) connect(a,b);
  const nodes=new Map<string,number>();
  function node(id:string) {
    const r=root(id);
    if(!nodes.has(r.id)) nodes.set(r.id,nodes.size);
    return {index:nodes.get(r.id)!,v:r.v};
  }
  const components=branches.map(b=>({...b,x:node(b.a),y:node(b.b)}));
  for(const c of components) if(c.kind==='cell' && trace(c.a,false).has(c.b)) fault='Short circuit · '+c.key;
  const n=nodes.size;
  let volts=new Float64Array(n);
  const drop=(c:typeof components[number])=>volts[c.x.index]-volts[c.y.index]+c.x.v-c.y.v;
  const active=new Set<string>();
  // Nodal conductance matrix. Tiny reference conductance stabilizes islands.
  for(let iteration=0;!fault;iteration++) {
    const m=Array.from({length:n},(_,i)=>{const row=new Float64Array(n+1);row[i]=1e-11;return row;});
    for(const c of components) {
      if((c.kind==='led'||c.kind==='diode') && !active.has(c.key)) continue;
      const i=c.x.index,j=c.y.index;
      if(i===j) continue;
      const g=1/c.ohms;
      const rhs=g*(c.knee-c.x.v+c.y.v);
      m[i][i]+=g;m[j][j]+=g;m[i][j]-=g;m[j][i]-=g;
      m[i][n]+=rhs;m[j][n]-=rhs;
    }
    // Symmetric positive definite after adding the reference conductance.
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) {
      if(!m[j][i]) continue;
      const factor=m[j][i]/m[i][i];
      for(let k=i;k<=n;k++) m[j][k]-=factor*m[i][k];
    }
    for(let i=n-1;i>=0;i--) {
      let value=m[i][n];
      for(let j=i+1;j<n;j++) value-=m[i][j]*volts[j];
      volts[i]=value/m[i][i];
    }
    let changed=false;
    for(const c of components) {
      if((c.kind!=='led' && c.kind!=='diode') || failed.has(c.key)) continue;
      const v=drop(c);
      if(v>c.knee+1e-7 && !active.has(c.key)) {active.add(c.key);changed=true;}
      if(v<c.knee-1e-7 && active.delete(c.key)) changed=true;
    }
    if(!changed) break;
    if(iteration>2*components.length+4) fault='Unable to solve this circuit';
  }
  function trace(a:string,throughResistors:boolean) {
    const group=new Set([a]);
    for(const from of group) {
      for(const to of links.get(from)??[]) group.add(to);
      if(throughResistors) for(const b of branches) {
        if(b.kind!=='resistor' && b.kind!=='capacitor' && !(b.kind==='diode' && active.has(b.key))) continue;
        if(b.a===from) group.add(b.b);
        if(b.b===from) group.add(b.a);
      }
    }
    // Trace only conductive wiring, never through a voltage source.
    return group;
  }
  const terminals=boards?.map(signals);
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
      for(const part of branches) {
        if(kindOf(part.key)!=='resistor' && !(part.kind==='diode'&&active.has(part.key)))continue;
        const other=part.a===from?part.b:part.b===from?part.a:undefined;
        if(other && !path.has(other))for(const name of trace(other,false))path.add(name);
      }
    }
    return path;
  }
  const enabled=terminals&&!fault?terminals.filter(b=>kindOf(b.key)==='uno'||controls[b.key]):[];
  const physical=(id:string)=>trace(id,false);
  const passive=branches.filter(b=>b.kind==='resistor'&&kindOf(b.key)==='resistor');
  const routes=enabled.length?serialRoutes(enabled,physical,supplyNets,passive):[];
  const spi=enabled.length>1?{boards:enabled,links,rails:supplyNets,resistors:passive}:undefined;
  const pads=terminals?.flatMap(b=>b.contacts);
  const readings:Reading[]=[];
  for(const c of components) {
    if(c.kind!=='led') continue;
    const v=fault?0:drop(c);
    const ma=active.has(c.key)&&!fault?Math.max(0,1000*(v-c.knee)/c.ohms):0;
    const burned=failed.has(c.key)||ma>ledLimits.maxMA+1e-5||v < -ledLimits.reverseVolts;
    const feed=signalPath(c.a);
    readings.push({key:c.key,part:c.part,channel:c.channel,volts:v,ma:burned?0:ma,source:pads?.find(p=>p.mode==='high'&&feed.has(p.id))?.id??activeEsp?.pins.find(p=>p.gpio!==undefined && feed.has(p.id) && layout.parts[activeEsp.key].gpio?.[p.gpio]==='high')?.id ?? sources.find(id=>feed.has(id)),
      state:burned?'Burned out':fault?'Off':trace(c.a,false).has(c.b)?'Bypassed':ma>.001?'On':v<-.01?'Reversed':'Off'});
  }
  const nano=espBoards.find(b=>b.key===target && b.kind==='nano');
  const reset=!!nano && !controls[nano.key];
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
        if(!ground.has(b.ground)||(kindOf(b.key)!=='uno'&&!controls[b.key]))continue;
        for(const pad of b.contacts)if(!pad.inputOnly&&signal.has(pad.id))outputs.push(pad.channel);
      }
    }else if(activeEsp && controls[activeEsp.key] && ground.has(activeEsp.ground)) {
      for(const s of activeEsp.pins) if(s.gpio!==undefined && !s.inputOnly && signal.has(s.id)) outputs.push(s.gpio);
    }
    if(!terminals && !reset && controller && groundPins.some(name=>ground.has(avrPin(controller,name)))) {
      for(let i=0;i<20;i++) if(signal.has(avrPin(controller,i<14?'D'+i:'A'+(i-14)))) outputs.push(activeEsp?64+i:i);
    }
    const issue=fault?'Supply fault':v<-.1?'Reversed supply':v<.1?'Check VCC and GND':
      v<4.5?'Low supply':v>6?'Overvoltage':tied?'Signal tied to supply':
      outputs.length>1?'Multiple signal sources':!outputs.length?'Check SIG and common GND':'';
    const motor=motorModel(v,layout.parts[key].loadPercent??0,false);
    return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,speed:motor.speed,stalled:!issue&&motor.stalled,issue,pin:issue?undefined:outputs[0]};
  });
  const controller=controllers[0];
  const gpio=controller?Array.from({length:20},(_,i)=>avrPin(controller,i<14?'D'+i:'A'+(i-14))):[];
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
  function inspect(controller:string|undefined,i2c:EspI2c|undefined,driven:number){
    const activeEsp=i2c?espBoards.find(b=>b.key===i2c.key):undefined;
    const nano=espBoards.find(b=>b.key===controller&&b.kind==='nano');
    const reset=!!nano&&!controls[nano.key];
    const gpio=controller?Array.from({length:20},(_,i)=>avrPin(controller,i<14?'D'+i:'A'+(i-14))):[];
    const grounds=controller?groundPins.map(name=>avrPin(controller,name)):[];
    const rails=controller?[avrPin(controller,'5V'),avrPin(controller,'3V3')]:[];
    const bus:LcdBus={},avrBus:LcdBus={};
    const displays=components.filter(c=>c.kind==='lcd').map(c=>{
      const key=c.key;
      const v=fault?0:drop(c);
      const power=v>=4.5 && v<=5.5;
      const data=root(pin(key,'LCD SDA')),clock=root(pin(key,'LCD SCL'));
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
      const sda=esp?gpio(i2c?.sda??(esp.kind==='nodeWifi'?4:21)):uno&&avrPin(uno,'SDA');
      const scl=esp?gpio(i2c?.scl??(esp.kind==='nodeWifi'?5:22)):uno&&avrPin(uno,'SCL');
      const gnd=esp?.ground??(uno&&avrPin(uno,'GND'));
      const onAvr=!!(activeEsp && uno && same(avrPin(uno,'GND'),ground) &&
        same(avrPin(uno,'SDA'),data) && same(avrPin(uno,'SCL'),clock));
      const linked=onAvr || gnd && sda && scl && same(gnd,ground) && same(sda,data) && same(scl,clock);
      const swapped=sda && scl && same(scl,data) && same(sda,clock);
      const tied=data.id===clock.id || [ground.id,root(c.a).id,...(esp?[root(esp.rail).id,root(esp.vin).id]:[])]
        .some(id=>data.id===id || clock.id===id);
      const issue=fault?'Supply fault':v<-.1?'Reversed supply':v>5.5?'Overvoltage':
        v<.1?'Check VCC and GND':!power?'Low supply · 5 V required':tied?'I²C line short':
        swapped?'SDA and SCL swapped':reset || (esp && !controls[esp.key])?'Controller in reset':!linked?'Check SDA, SCL and common GND':'';
      if(power) (onAvr?avrBus:bus)[key]=issue?'power':layout.parts[key].lcdAddress===63?63:'ready';
      return {key,volts:v,ma:Math.abs(v)*1000/c.ohms,issue,power};
    });
    const digital:DigitalWiring={nets:[],sonar:[]};
    if(reset) digital.reset=true;
  
    function measured(id:string) {
      const referencePin=grounds[0]??activeEsp?.ground;
      if(!referencePin || fault) return;
      const connected=trace(id,true);
      const reference=root(referencePin).id;
      if(!Array.from(connected).some(name=>root(name).id===reference)) return;
      return Math.round((potential(id)-potential(referencePin))*1e6)/1e6;
    }
    const channels=controller?Array.from({length:nano?8:6},(_,i)=>avrPin(controller,'A'+i)):[];
    const analog=channels.map(measured);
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
        const throughResistors=trace(id,true);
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
      const echoDriven=activeEsp?['high','low'].includes(layout.parts[activeEsp.key].gpio?.[echo]??''):!!(driven&(1<<echo));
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
  for(const b of boards??[])ports.set(b.key,inspect(b.esp?undefined:b.key,b.esp,b.driven));
  const wireLinks=enabled.some(b=>b.address)?wireRoutes(enabled,id=>trace(id,false),supplyNets,potential):[];
  const views=[...ports.values()];
  const primary=views[0]??inspect(controller,i2c,driven);
  const {bus,avrBus,digital}=primary;
  const displays=primary.displays.map((d,i)=>views.find(v=>!v.displays[i].issue)?.displays[i]??d);
  const sonars=primary.sonars.map((d,i)=>views.find(v=>!v.sonars[i].issue)?.sonars[i]??d);
  const trimmers=primary.trimmers.map((d,i)=>views.find(v=>v.trimmers[i].inputs.length)?.trimmers[i]??d);
  const buzzers=components.filter(c=>c.kind==='activeBuzzer'||c.kind==='passiveBuzzer').map(c=>{
    const plus=signalPath(c.a),minus=signalPath(c.b);
    const pins=pads?.filter(p=>p.output&&(plus.has(p.id)||minus.has(p.id))).map(p=>p.channel)??activeEsp?.pins.flatMap(s=>s.gpio!==undefined && (plus.has(s.id)||minus.has(s.id))?[s.gpio]:[])??[];
    if(!terminals)gpio.forEach((id,i)=>{if((driven&(1<<i)) && (plus.has(id)||minus.has(id)))pins.push(activeEsp?64+i:i);});
    const volts=fault?0:drop(c);
    return {key:c.key,active:c.kind==='activeBuzzer',volts,ma:1000*Math.abs(volts)/c.ohms,pins,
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
  const charges:Record<string,number>={};
  function milliamps(c:typeof components[number]) {
    if(fault || ((c.kind==='led'||c.kind==='diode')&&!active.has(c.key))) return 0;
    return 1000*(drop(c)-c.knee)/c.ohms;
  }
  function current(key:string) {
    const c=components.find(c=>c.key===key);
    return c?milliamps(c):0;
  }
  function delivered(id:string) {
    const group=trace(id,false);
    return components.reduce((total,c)=>total+milliamps(c)*(Number(group.has(c.a))-Number(group.has(c.b))),0);
  }
  for(const [key,p] of Object.entries(layout.parts)) {
    const kind=kindOf(key);
    if(p.hidden || !isPowerPart(kind)) continue;
    const reading=readPart(key,kind,layout,fault,potential,current,delivered,next,logic);
    if(kind==='ttMotor'){
      charges[key+':rpm']=advanceMotor(reading,charge,dt,p.loadPercent??0,!!(p.wheel||p.rearWheel));
      for(const sign of ['+','−']){
        const path=signalPath(pin(key,'TT '+sign));
        if([...path].some(id=>/^(?:U[0-9]+ )?D[0-9]+$/.test(id))||
          espBoards.some(board=>board.pins.some(p=>p.gpio!==undefined&&path.has(p.id))))
          reading.issue='GPIO overload risk · use a motor driver';
      }
    }
    devices.push(reading);
    if(kind==='capacitor') charges[key]=fault?charge[key]??0:reading.volts-reading.ma*capacitorEsr/1000;
    if(isHolder(kind)){
      const capacity=capacityOf(p),id=key+':mah';
      const start=Math.min(capacity,charge[id]??capacity);
      reading.remainingMah=charges[id]=Math.max(0,start-Math.max(0,reading.ma)*dt/3600);
      if(!start&&reading.enabled){reading.enabled=false;reading.issue='Battery depleted';}
    }
    if(kind==='relay'&&charge[key+':contact']!==undefined){
      const id=key+':contact',target=Number(reading.enabled);
      charges[id]=target;
      reading.enabled=!!charge[id];
      if(target!==charge[id]&&!reading.issue)reading.issue=target?'Pulling in':'Releasing';
    }
  }
  const esp=espBoards.map(board=>readEsp(board,fault,next,potential,current,(a,b)=>{
    const reference=root(b).id;
    return root(a).id===reference || Array.from(trace(a,true)).some(id=>root(id).id===reference);
  }));
  const resistors=components.filter(c=>c.kind==='resistor'&&layout.parts[c.key]&&kindOf(c.key)==='resistor').map(c=>{
    const watts=fault?0:drop(c)**2/c.ohms;
    const id=c.key+':temp',old=charge[id]??25;
    // Approximate 1/4 W part, 300 K/W thermal resistance and 15 s time constant.
    const temperature=charges[id]=old+(25+300*watts-old)*(-Math.expm1(-dt/15));
    return {key:c.key,watts,temperature};
  });
  return {ports,spi,wireLinks,routes,uart,avrBus,esp,resistors,devices,charges,trimmers,readings,fault,bus,displays,servos,sonars,digital,buzzers};
}
