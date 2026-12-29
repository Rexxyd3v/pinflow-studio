import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,getSockets,jumperSeat,snapMount,pin,net,type Layout} from '../src/circuit/bench.ts';
import {wireEnd} from '../src/circuit/flatWires.ts';
import {allParts,matches} from '../src/circuit/componentCatalog.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {sensors,sensorValues,sensorKinds,isBareSensor,type SensorKind} from '../src/electronics/sensors.ts';
import {DallasProbe,dhtFrame,timedSensors} from '../src/electronics/sensorSignals.ts';
import {LcdNetwork} from '../src/electronics/lcd.ts';
import type {SensorLine} from '../src/electronics/digital.ts';

function link(l:Layout,a:string,b:string){l.wires.push({a,b,color:'#231123'});}
function fixture(kind:SensorKind){
  const l=emptyBench();
  l.parts.uno={x:-100,z:0};
  l.parts[kind]={x:0,z:0,sense:sensorValues(kind,{})};
  link(l,'5V',sensors[kind].id+(kind==='loadCell'?' E+':' VCC'));
  link(l,'GND 1',sensors[kind].id+(kind==='loadCell'?' E-':' GND'));
  return l;
}
test('Exactly one entry per new sensor, real contacts, saved controls, no output without supply',()=>{
  for(const kind of sensorKinds){
    const s=sensors[kind],l=fixture(kind);
    assert.equal(allParts.filter(item=>item===kind).length,1);
    assert.ok(matches(kind,s.id));
    let parsed:Layout;
    assert.doesNotThrow(()=>{parsed=parseBench(l);},kind);
    const r=solveDC(parsed!).sensorReadings[0];
    assert.ok(r.enabled&&!r.issue,kind);
    l.wires.pop();
    const off=solveDC(l).sensorReadings[0];
    assert.ok(!off.enabled,kind);
    l.parts[kind+'2']={x:90,z:0};
    const sockets=getSockets(l).filter(x=>x.part===kind+'2');
    assert.deepEqual(sockets.map(x=>x.id),s.pins.map(label=>pin(kind+'2',s.id+' '+label)));
    if(isBareSensor(kind)){
      l.parts.breadboard={x:0,z:80};l.wires=[];
      const mounted=snapMount(l,kind,{x:0,z:87.62})!;
      assert.equal(new Set(parseBench(mounted).parts[kind].holes?.map(net)).size,s.pins.length);
    }else{
      for(const socket of sockets)assert.ok(jumperSeat(l.parts[kind+'2'],socket).female);
    }
    l.parts[kind].sense=[Infinity];
    assert.throws(()=>parseBench(l));
  }
});
test('DHT11 side header and PIR underside leads keep their physical seats when rotated',()=>{
  const dht=fixture('dhtBlue'),pir=fixture('pir');
  link(dht,'DHT11 DOUT','D4');link(pir,'PIR OUT','D2');
  assert.deepEqual(getSockets(dht).filter(s=>s.part==='dhtBlue').map(s=>s.id),['DHT11 DOUT','DHT11 GND','DHT11 VCC']);
  assert.equal(solveDC(parseBench(dht)).digital.sensors?.[0].pin,4);
  for(const turn of [0,1,2,3]){
    dht.parts.dhtBlue.turn=pir.parts.pir.turn=turn;
    const d=wireEnd(dht,dht.wires[2],'DHT11 DOUT')!;
    const p=wireEnd(pir,pir.wires[2],'PIR OUT')!;
    assert.ok(d.seat.female&&p.seat.female);
    assert.equal(d.seat.direction.y,0);
    assert.equal(d.seat.y,4.36);
    assert.ok(Math.abs(d.seat.x*d.seat.direction.x+d.seat.z*d.seat.direction.z-11.65)<1e-6);
    assert.equal(p.seat.direction.y,-1);
    assert.ok(p.tip.y>1.35);
    assert.ok(p.seat.x*p.outward.x+p.seat.z*p.outward.z>10);
  }
  dht.wires.shift();
  assert.ok(!solveDC(dht).digital.sensors?.length);
});
test('ADC outputs and comparators respond to independently adjustable signal and trip points',()=>{
  for(const kind of ['soilProbe','rainPlate','flame','gasSmoke','gasAir','soundMic','tcrt'] as const){
    const s=sensors[kind],l=fixture(kind);
    link(l,s.id+' AO','A0');link(l,s.id+' DO','D3');
    l.parts[kind].sense=[10,60];
    const a=solveDC(l);
    l.parts[kind].sense=[80,60];
    const b=solveDC(l);
    assert.ok(a.sensorReadings[0]&&b.sensorReadings[0],kind);
    const digital=(r:typeof a)=>r.digital.nets.find(n=>n.pins.includes(3))?.level;
    assert.ok(!a.fault&&!b.fault);
    assert.equal(a.sensorReadings[0].detected,false);
    assert.equal(b.sensorReadings[0].detected,true);
    assert.ok(Math.abs(a.digital.analog![0]-b.digital.analog![0])>3.4);
    assert.equal(typeof digital(a),'boolean');
    assert.notEqual(digital(a),digital(b));
  }
});
test('TCRT5000 AO follows reflected light and its trimmer threshold switches active-low DO',()=>{
  const l=fixture('tcrt');
  link(l,'TCRT5000 AO','A0');link(l,'TCRT5000 DO','D2');
  l.parts.tcrt.sense=[20,50];
  const dark=solveDC(parseBench(l));
  assert.equal(dark.sensorReadings[0].detected,false);
  assert.equal(dark.digital.nets.find(n=>n.pins.includes(2))?.level,true);
  const darkAo=dark.digital.analog![0];
  l.parts.tcrt.sense=[80,50];
  const bright=solveDC(parseBench(l));
  assert.equal(bright.sensorReadings[0].detected,true);
  assert.equal(bright.digital.nets.find(n=>n.pins.includes(2))?.level,false);
  assert.ok(bright.digital.analog![0]<darkAo);
  l.parts.tcrt.sense=[80,90];
  assert.equal(solveDC(l).sensorReadings[0].detected,false);
});
test('Obstacle and magnetic switches are active low. PIR stays high until the timer expires',()=>{
  for(const kind of ['obstacle','hallSwitch','pir'] as const){
    const l=fixture(kind);
    link(l,sensors[kind].id+(kind==='hallSwitch'?' S':' OUT'),'D2');
    const idle=solveDC(l);
    l.parts[kind].sense![0]=1;
    const on=solveDC(l);
    assert.equal(on.digital.nets.find(n=>n.pins.includes(2))?.level,kind==='pir');
    assert.equal(idle.digital.nets.find(n=>n.pins.includes(2))?.level,kind!=='pir');
    if(kind==='pir'){
      l.parts.pir.sense![0]=0;
      const held=solveDC(l,0,0,new Set(),{},new Set(),{},on.charges,4);
      assert.ok(held.sensorReadings[0].detected);
      assert.ok(!solveDC(l,0,0,new Set(),{},new Set(),{},held.charges).sensorReadings[0].detected);
    }
  }
});
test('Joystick supplies two independent analog channels and closes the normally open button',()=>{
  const l=fixture('joystick');
  link(l,'KY023 VRx','A0');link(l,'KY023 VRy','A1');link(l,'KY023 SW','D4');
  l.parts.joystick.sense=[-100,50,1];
  const d=solveDC(l).digital;
  assert.deepEqual(d.analog!.slice(0,2),[0,3.75]);
  assert.equal(d.nets.find(n=>n.pins.includes(4))?.level,false);
});
test('MPU6050 needs SDA/SCL and returns WHO_AM_I and signed accelerometer samples over Wire',()=>{
  const l=fixture('motionImu');
  link(l,'SDA','MPU6050 SDA');link(l,'SCL','MPU6050 SCL');
  l.parts.motionImu.sense=[0,90,0,0,0,25];
  const network=new LcdNetwork();
  network.setMotion(solveDC(l).digital.imu!);
  assert.ok(network.connect(104));
  network.write(117);network.connect(104,false);assert.equal(network.read(),104);
  network.connect(104);network.write(107);network.write(0);network.stop();
  network.connect(104);network.write(59);network.connect(104,false);
  assert.deepEqual([network.read(),network.read()],[192,0]);
  link(l,'3V3','MPU6050 AD0');
  assert.equal(solveDC(l).digital.imu![0].address,105);
  l.wires.splice(2,1);
  assert.equal(solveDC(l).digital.imu,undefined);
});
test('DS18B20 responds to ROM search, conversion and scratchpad reads including negative values',()=>{
  const d=new DallasProbe('dallas');
  const write=(n:number)=>{for(let i=0;i<8;i++)d.slot(n>>i&1,-12.5)};
  const read=()=>Array.from({length:8},(_,i)=>d.slot(1,0)<<i).reduce((a,b)=>a+b);
  write(240);
  for(const b of d.rom)for(let i=0;i<8;i++){
    const bit=b>>i&1;assert.equal(d.slot(1,0),bit);assert.equal(d.slot(1,0),1-bit);d.slot(bit,0);
  }
  d.reset();write(204);write(68);d.reset();write(85);d.rom.forEach(write);write(190);
  assert.deepEqual([read(),read()],[56,255]);
});
test('Two DS18B20s share D2, enumerate both ROMs and retain independent temperatures',()=>{
  const l=emptyBench();
  l.parts.uno={x:-100,z:0};
  l.parts.breadboard={x:0,z:70};
  for(const [i,key] of ['dallas','dallas2'].entries()){
    l.parts[key]={x:i*45,z:0,sense:[17+20*i]};
    for(const [j,label] of ['GND','DQ','VCC'].entries()){
      link(l,pin(key,'DS18B20 '+label),'BB '+(i?'B':'A')+(j+1));
      if(!i)link(l,['GND 1','D2','5V'][j],'BB C'+(j+1));
    }
  }
  l.parts.resistor={x:40,z:70,resistance:4700};
  link(l,'R1 A','BB D2');link(l,'R1 B','BB D3');
  const lines=solveDC(parseBench(l)).digital.sensors!;
  assert.equal(lines.length,2);
  let now=0;
  const events:{at:number;fn:()=>void}[]=[],levels:boolean[]=[];
  const bus=timedSensors(()=>now,(us,fn)=>events.push({at:now+us,fn}),()=>bus.levels(levels));
  bus.update(lines);
  const advance=(t:number)=>{
    while(events.length&&events[0].at<=t)events.shift()!.fn();
    now=t;
  };
  function slot(width:number){
    bus.edge(2,true);now+=width;bus.edge(2,false);
    const release=now;
    advance(release+10);
    const bit=Number(levels[2]);
    advance(release+(width>450?480:65));
    return bit;
  }
  const send=(byte:number)=>{for(let i=0;i<8;i++)slot(byte>>i&1?5:55);};
  const read=()=>Array.from({length:8},(_,i)=>slot(5)<<i).reduce((a,b)=>a+b);
  slot(480);send(0xcc);send(0x44);
  for(const line of lines){
    const rom=new DallasProbe(line.key).rom;
    slot(480);send(0xf0);
    let conflicts=0;
    for(let i=0;i<64;i++){
      const bit=slot(5),inverse=slot(5),wanted=rom[i>>3]>>(i%8)&1;
      if(bit===inverse){assert.equal(bit,0);conflicts++;}
      else assert.equal(bit,wanted);
      slot(wanted?5:55);
    }
    assert.equal(conflicts,1);
    slot(480);send(0x55);rom.forEach(send);
    bus.update([...lines].reverse());
    send(0xbe);
    assert.equal((read()+(read()<<8))/16,line.values[0]);
  }
  bus.update([lines[0]]);
  slot(480);send(0x33);
  assert.deepEqual(Array.from({length:8},read),new DallasProbe(lines[0].key).rom);
});
test('DHT checksums, NEC timings and two directions of encoder phase',()=>{
  const line:SensorLine={key:'dhtWhite',kind:'dhtWhite',pin:3,values:[-1.2,50],press:0};
  assert.deepEqual(dhtFrame(line),[1,244,128,12,129]);
  let now=0;
  const edges:{time:number;fn:()=>void}[]=[],levels:boolean[]=[];
  const bus=timedSensors(()=>now,(us,fn)=>edges.push({time:now+us,fn}),()=>bus.levels(levels));
  bus.update([line]);bus.edge(3,true);now+=1100;bus.edge(3,false);
  assert.equal(edges.length,84);
  edges.length=0;
  const ir:SensorLine={...line,kind:'infrared',key:'infrared',values:[3,9]};
  bus.update([ir]);bus.update([{...ir,press:1}]);
  assert.equal(edges.length,68);assert.equal(edges[1].time-edges[0].time,9000);
  edges.length=0;
  const rot:SensorLine={...line,kind:'rotary',key:'rotary',values:[0,0],second:4};
  bus.update([rot]);bus.update([{...rot,values:[1,0]}]);bus.update([rot]);
  assert.deepEqual(edges.map(e=>{e.fn();return Number(levels[3])*2+Number(levels[4]);}),[1,0,2,3,2,0,1,3]);
});
