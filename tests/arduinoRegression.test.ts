import {sweepArm} from '../src/robotics/armCollision.ts';
import {armPose,pedestal} from '../src/robotics/robotArm.ts';
import {brownoutGuard} from '../src/electronics/digital.ts';
import {buzzerStates} from '../src/electronics/buzzer.ts';

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {avrPin,type BoardDrive} from '../src/boards/boardSignals.ts';
import {ledProfiles,type LedColor} from '../src/electronics/componentValues.ts';
import {checkAvrUpload} from '../src/boards/avr/avrUpload.ts';
import {holderSlots,terminals,type PowerPart,gearSeats,emptyBench,parseBench,net,getSockets,place,rotatePart,nudgePart,sizes,removePart,boundsOf,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {speakerLoad} from '../src/electronics/speaker.ts';
import {carExample} from '../src/robotics/car.ts';
import {casterStep,moveRobot,initialPose,advanceVehicle,vehicleMass} from '../src/robotics/robotMotion.ts';
import {duplicateSelection,groupSelection,selectionSet,transformSelection} from '../src/circuit/selection.ts';

const wire=(a:string,b:string)=>({a,b,color:'#128fac'});
const at={x:0,z:0};
function rig(key:string,parts:string[]=[],circuit?:Layout){
  const l=circuit??emptyBench();
  if(circuit&&key==='nano'){
    delete l.parts.uno;
    for(const w of l.wires)if(/^(D\d|GND|5V)/.test(w.a))w.a=avrPin(key,w.a);
  }
  l.parts[key]=at;
  for(const [i,part] of parts.entries())l.parts[part]={x:80+i*40,z:0};
  const drive:BoardDrive={key,outputs:0,driven:0};
  const link=(a:string,b:string)=>l.wires.push(wire(avrPin(key,a),b));
  const run=(state:Record<string,number>={},dt=.02,pressed=new Set<string>())=>
    solveDC(l,0,0,undefined,{},pressed,{},state,dt,undefined,undefined,[drive]);
  return {l,drive,link,run};
}

for(const key of ['uno','nano']){
  test(key+' bridge loads, mute, short circuit and cooldown preserve the decoder state',()=>{
    const fixture=JSON.parse(readFileSync('examples/DFPlayer-Mini.pinflow.json','utf8'));
    const {l,drive,run}=rig(key,[],parseBench(fixture.circuit));
    const spectrum=new Float32Array(32).fill(-Infinity);spectrum[10]=-6;
    let last=Infinity;
    for(const ohms of [4,8,16] as const){
      l.parts.speaker.speakerOhms=ohms;
      drive.audioLoad={dfPlayer:{...speakerLoad(.35,spectrum,100,25,ohms),playing:true}};
      const p=run().players[0];
      assert.equal(p.nominalOhms,ohms);
      assert.equal(p.speaker,'speaker');
      assert.ok(p.amps>0&&p.amps<last);
      last=p.amps;
      assert.equal(p.busy,true);
      assert.equal(p.busyPins[0].level,false);
      assert.equal(p.routes[0].board,key);
    }
    const spk=l.wires.find(w=>w.a==='DF SPK2')!;
    spk.b='DF GND2';
    const short=run().players[0];
    assert.equal(short.issue,'Speaker output short');
    assert.equal(short.watts,0);
    assert.equal(short.busy,true);
    assert.equal(short.routes.length,1);
    l.wires.splice(l.wires.indexOf(spk),1);
    const open=run({'speaker:temp':95},30);
    assert.ok(open.charges['speaker:temp']<45);
    assert.equal(open.players[0].busy,true);
    assert.equal(open.players[0].watts,0);
    l.wires.push(wire('DF SPK2','SPK −'));
    assert.ok(run(open.charges).players[0].watts>0);
    drive.audioLoad={dfPlayer:{playing:true,amps:0,rms:0,watts:0}};
    assert.equal(run().players[0].busy,true);
    l.wires=l.wires.filter(w=>w.b!=='DF VCC');
    assert.equal(run().players[0].busy,false);
  });

  test(key+' all 20 digital outputs source and sink, analog inputs measure both rails',()=>{
    const {l,drive,link,run}=rig(key,['resistor']);
    l.parts.resistor.resistance=1000;
    for(let n=0;n<20;n++){
      const pad=n<14?'D'+n:'A'+(n-14);
      drive.driven=drive.outputs=1<<n;
      l.wires=[];
      link(pad,'R1 A');link('GND 1','R1 B');
      assert.ok(run().resistors[0].watts>.021,pad+' source');
      drive.outputs=0;
      l.wires.pop();link('5V','R1 B');
      assert.ok(run().resistors[0].watts>.021,pad+' sink');
    }
    drive.driven=0;
    for(let n=0;n<(key==='nano'?8:6);n++){
      for(const [rail,v] of [['3V3',3.3],['5V',5]] as const){
        l.wires=[];link(rail,avrPin(key,'A'+n));
        assert.equal(run().digital.analog?.[n],v);
      }
    }
  });

  test(key+' damaged GPIO remains high impedance after successive cooldowns',()=>{
    const {l,drive,link,run}=rig(key,['resistor']);
    l.parts.resistor.resistance=100;
    link('D6','R1 A');link('GND 1','R1 B');
    drive.driven=drive.outputs=1<<6;
    let r=run({},10);
    assert.deepEqual(r.protectedBoards[0].damaged,[6]);
    for(let i=0;i<3;i++){
      r=run(r.charges,120);
      assert.deepEqual(r.protectedBoards[0].damaged,[6]);
      assert.ok(r.resistors[0].watts<1e-6);
    }
    assert.ok(run().resistors[0].watts>.1);
  });

  test(key+' external VIN, disconnected return, held reset, fuse cooldown and restart',()=>{
    const {l,run,link}=rig(key,['batteryTriple']);
    const reset=(state={})=>!!run(state).digital.reset;
    assert.equal(reset(),false);
    for(const contact of key==='nano'?['RST1','RST2']:['RESET']){
      link(contact,avrPin(key,'GND 2'));assert.equal(reset(),true);
      l.wires=[];assert.equal(reset(),false);
    }
    l.parts[key]={...at,usb:false};
    link('VIN','TRIPLE +');assert.equal(reset(),true);
    link('GND 1','TRIPLE −');assert.equal(reset(),false);
    l.wires=[];assert.equal(reset(),true);
    l.parts[key]=at;
    const state={[key+':trip']:1,[key+':fuse']:110};
    const cooling=run(state,60);
    assert.equal(!!cooling.digital.reset,true);
    assert.equal(reset(cooling.charges),false);
  });

  test(key+' trimmer endpoints reverse, pressed input and ultrasonic power recover',()=>{
    const {l,drive,link,run}=rig(key,['trimmer','button','sonar']);
    link('5V','POT 3');link('GND 1','POT 1');link('A0','POT W');
    link('D2','SW A1');link('GND 1','SW B2');
    drive.pullups=1<<2;
    for(const wiper of [0,50,100]){
      l.parts.trimmer.wiper=wiper;
      const a=run().digital.analog![0];
      [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
      const b=run().digital.analog![0];
      assert.ok(Math.abs(a+b-5)<.02&&Math.abs(a-wiper*.05)<.02);
      [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
    }
    for(const pressed of [false,true,false]){
      const r=run({},.01,new Set(pressed?['button']:[]));
      assert.equal(r.digital.nets.find(n=>n.pins.includes(2))?.level,!pressed);
    }
    link('D7','SONAR TRIG');link('D8','SONAR ECHO');link('GND 2','SONAR GND');
    for(const v of ['5V','3V3','5V']){
      link(v,'SONAR VCC');
      assert.equal(run().digital.sonar.length,v==='5V'?1:0);
      l.wires.pop();
    }
  });
}

test('breadboard strips isolate center gaps, rails, rows and duplicate boards',()=>{
  for(const kind of ['breadboard','halfboard','fullboard']){
    const l=emptyBench();l.parts[kind]=at;l.parts[kind+'2']={x:200,z:0};
    const byNet=new Map<string,string[]>();
    for(const s of getSockets(l).filter(s=>s.part===kind||s.part===kind+'2')){
      const id=net(s.id);
      if(!byNet.has(id))byNet.set(id,[]);
      byNet.get(id)!.push(s.id);
    }
    for(const ids of byNet.values()){
      assert.equal(new Set(ids.map(id=>id.split(' ')[0])).size,1);
      if(/[+-]/.test(ids[0]))assert.equal(ids.length,kind==='halfboard'?25:50);
      else assert.equal(ids.length,5);
    }
  }
});

for(const name of ['carTwo','carFour'] as const)test(name+' collision, reverse, steering, payload and braking',()=>{
  const l=carExample(name).circuit;
  const deck=name==='carTwo'?'chassisTwo':'chassisFour';
  const start=initialPose(l,deck);
  const body=vehicleMass(l,deck);
  const stopped={linear:0,yaw:0};
  const v=advanceVehicle(stopped,{linear:500,yaw:0},body,.92,.02);
  const heavy=advanceVehicle(stopped,{linear:500,yaw:0},{...body,mass:body.mass+500},.92,.02);
  assert.ok(v.linear>heavy.linear);
  assert.equal(advanceVehicle(v,stopped,body,.92,1).linear,0);
  const steer=moveRobot(l,deck,start,0,1,.1);
  assert.ok(steer.pose.angle>0);
  const edge={...start,angle:Math.PI/2,z:290};
  const open=moveRobot(l,deck,edge,-500,0,10);
  assert.equal(open.collision,false);
  assert.ok(Math.abs(open.pose.z-5290)<.001);
  const distant=moveRobot(l,deck,start,500,0,10);
  assert.ok(!distant.collision && distant.pose.x< -4900);
  l.parts.batteryQuad={x:distant.pose.x-300,z:distant.pose.z};
  const obstacle=moveRobot(l,deck,distant.pose,500,0,1);
  assert.ok(obstacle.collision && obstacle.pose.x>=l.parts.batteryQuad.x+boundsOf(deck)[0]);
  l.parts.batteryQuad={x:-220,z:0};
  const hit=moveRobot(l,deck,start,500,0,1);
  assert.equal(hit.collision,true);
  const reverse=moveRobot(l,deck,hit.pose,-100,0,.1);
  assert.ok(!reverse.collision&&reverse.pose.x>hit.pose.x);
});

test('all non-ESP parts retain physics and group identity across movement, copy and restore',()=>{
  for(const part of Object.keys(sizes).filter(k=>!['espDev','nodeMcu'].includes(k))){
    const l=place(emptyBench(),part,{x:part.startsWith("chassis")?-100:0,z:0})!;
    l.physics={losses:true,bounce:true,light:50,grip:40,traction:50,payload:5};
    const moved=nudgePart(rotatePart(l,part)!,part,'ArrowRight')!;
    assert.ok(moved,part);
    const copied=duplicateSelection(moved,[part]);
    // The single articulated rig owns four connectors. Check grouping with
    // a cargo box instead of cloning a second simulation controller.
    if(part==='armBase')assert.equal(copied,undefined);
    else assert.ok(copied,part);
    const pair=[part,copied?.keys[0]??'parcel'];
    const group=groupSelection(copied?.layout??place(moved,'parcel',{x:160,z:0})!,pair);
    const shifted=transformSelection(group,[part],0,2.54)!;
    assert.ok(shifted,part);
    const saved=parseBench(JSON.parse(JSON.stringify(shifted)));
    assert.deepEqual(saved.physics,l.physics);
    assert.equal(selectionSet(saved,[part]).size,part==='armBase'?6:2,part);
    for(const id of pair)assert.ok(Math.abs(saved.parts[id].z-group.parts[id].z-2.54)<.00001);
    const deleted=removePart(saved,pair[1]);
    assert.ok(!deleted.parts[pair[1]]||deleted.parts[pair[1]].hidden);
    assert.ok(saved.parts[pair[1]]&&!saved.parts[pair[1]].hidden);
  }
});

test('caster swivels on pivot turns, reverses and stops at contact',()=>{
  const p={x:0,z:0,angle:0};
  const spin=casterStep(p,{...p,angle:.1},0,.2);
  assert.ok(spin.swivel>1);
  // Project the chord travelled by the 65 mm offset caster onto its rolling axis.
  assert.ok(Math.abs(spin.roll-2*65*Math.sin(.05)*Math.sin(spin.swivel)/13)<1e-6);
  const reverse=casterStep(p,{...p,x:13},0,.01);
  assert.ok(reverse.roll<0);
  assert.deepEqual(casterStep(p,p,reverse.swivel,.2),{swivel:reverse.swivel,roll:0});
  assert.equal(casterStep(p,{...p,x:-13},0,.1).roll,1);
});
for(const name of ['carTwo','carFour'] as const)test(name+' mounting holes, encoder shaft, and bracket spacing',()=>{
  const l=carExample(name).circuit;
  const deck=name==='carTwo'?'chassisTwo':'chassisFour';
  const mounted=Object.entries(l.parts).filter(([,p])=>p.deck===deck);
  const find=(kind:string,x:number,z:number)=>mounted.some(([key,p])=>key.startsWith(kind)&&
    Math.hypot(p.x-x,p.z-z)<.001);
  for(const seat of gearSeats(deck)){
    const axle=seat.x+(seat.turn?22:-22);
    assert.ok(find('encoderDisc',axle,(name==='carTwo'?20.3:23.3)*seat.side));
    assert.ok(find('wheel',axle,(name==='carTwo'?60:63)*seat.side));
    for(const side of [-1,1])assert.ok(find('motorBracket',seat.x,seat.z+side*10.55));
  }
  if(name==='carTwo')assert.ok(find('caster',65,0));
  else for(const x of [-1,1])for(const z of [-1,1]){
    assert.ok(find('spacer',91*x,45*z));
    assert.ok(find('spacer',16*x,64*z));
  }
});

test('AVR upload rejects terminal errors even on a zero exit, allowing a successful retry',async()=>{
  for(const error of ['avrdude: verification error, first mismatch at byte 0x0100',
      'avrdude: ser_open(): can\'t open device','Failed uploading: uploading error: exit status 1',
      'avrdude: initialization failed, rc=-1']){
    let log='';
    await assert.rejects(checkAvrUpload(async emit=>emit('\x1b[31m'+error+'\x1b[0m'),s=>log+=s),/upload failed/);
    assert.ok(log.includes(error));
  }
  await checkAvrUpload(async emit=>emit('avrdude: stk500_getsync() attempt 1 of 10: not in sync\navrdude: 500 bytes of flash verified'),()=>{});
  await assert.rejects(checkAvrUpload(async()=>{throw Error('Missing firmware');},()=>{}),/Missing firmware/);
});

for(const key of ['uno','nano']){
  test(key+' LED colors, polarity and independent RGB faults',()=>{
    const {l,link,run}=rig(key,['led','resistor']);
    link('5V','R1 A');l.wires.push(wire('R1 B','LED +'));link('GND 1','LED −');
    l.parts.resistor.resistance=330;
    for(const color of Object.keys(ledProfiles) as LedColor[]){
      l.parts.led.ledColor=color;
      const led=run().readings[0];
      assert.ok(led.ma>1&&led.ma<15,color);
      l.wires[1].b='LED −';l.wires[2].b='LED +';
      assert.equal(run().readings[0].ma,0);
      l.wires[1].b='LED +';l.wires[2].b='LED −';
    }
    l.parts.led.hidden=true;l.parts.rgb=at;l.parts.resistor2={x:0,z:100};
    l.wires=[];link('GND 1','RGB GND');link('5V','RGB R');
    for(const [n,color] of ['G','B'].entries()){
      link('5V','R'+(n+1)+' A');
      l.wires.push(wire('R'+(n+1)+' B','RGB '+color));
    }
    assert.deepEqual(run().readings.map(r=>r.state),['Burned out','On','On']);
  });
  test(key+' LCD on A4/A5 recovers after swapped data lines and loss of supply',()=>{
    const {l,link,run}=rig(key,['lcd']);
    link('A4','LCD SDA');link('A5','LCD SCL');link('GND 2','LCD GND');link('5V','LCD VCC');
    for(const address of [39,63]){
      l.parts.lcd.lcdAddress=address;
      assert.equal(run().displays[0].issue,'');
      l.wires[0].b='LCD SCL';l.wires[1].b='LCD SDA';
      assert.ok(run().displays[0].issue);
      l.wires[0].b='LCD SDA';l.wires[1].b='LCD SCL';
      const positive=l.wires.pop()!;
      assert.equal(run().displays[0].power,false);
      l.wires.push(positive);
      assert.equal(run().displays[0].issue,'');
    }
  });
}

test('AVR brownout needs continuous stable voltage, external RESET and noise restart the wait',()=>{
  const hold=brownoutGuard();
  const sample=(avcc:number,ms=20,reset=false)=>hold({nets:[],sonar:[],avcc,reset},ms);
  assert.equal(sample(5),false);
  for(const v of [2.6,2.71,5,5,2.72,5,5])assert.ok(sample(v));
  assert.ok(sample(5,20,true));
  for(let i=0;i<3;i++)assert.ok(sample(5));
  assert.equal(sample(5,5),false);
  assert.equal(sample(5),false);
  assert.ok(sample(5,1,true));
  assert.equal(sample(5),false);
});

test('arm stops at a thin obstacle between clear endpoints, backs out and resumes',()=>{
  const a=[30,90,90,90],b=[150,90,90,90];
  const {cx,cy}=armPose([90,90,90,90]);
  const x=pedestal.x+cx-20,z=pedestal.z;
  const hit=sweepArm(a,b,[{key:'wheel',min:[x,cy-15,z],max:[x+1,cy,z+.1]}]);
  assert.equal(hit.blocked.get(0),'wheel');
  assert.ok(hit.angles[0]>30&&hit.angles[0]<90);
  const box={key:'wheel',min:[x,cy-15,z],max:[x+1,cy,z+.1]} as const;
  assert.deepEqual(sweepArm(hit.angles,a,[{key:box.key,min:[...box.min],max:[...box.max]}]).angles,a);
  assert.deepEqual(sweepArm(hit.angles,b,[]).angles,b);
});

for(const key of ['uno','nano']){
  test(key+' 20-slot wheel pickup requires mounted shaft, free interrupt pin and power',()=>{
    const {l,run,drive}=rig(key,[],carExample('carTwo').circuit);
    const d=l.parts.encoderDisc;
    const sample=()=>run({'ttMotor:rpm':-120,'ttMotor2:rpm':120}).digital.encoders;
    assert.equal(sample(),undefined);
    d.pickup={board:key,pin:2};
    assert.deepEqual(sample(),[{key:'encoderDisc',pin:2,hz:40}]);
    drive.driven=4;assert.equal(sample(),undefined);drive.driven=0;
    l.parts.encoderDisc2.pickup=d.pickup;assert.equal(sample(),undefined);
    delete l.parts.encoderDisc2.pickup;
    l.parts[key]={x:0,z:0,usb:false};assert.equal(sample(),undefined);
    l.parts[key]={x:0,z:0};assert.equal(sample()?.length,1);
    d.x+=250;assert.equal(sample(),undefined);
  });
  test(key+' SG90 stall draws current, warms, loses torque, cools and fails open on prolonged overload',()=>{
    const {l,link,run}=rig(key,['servo']);
    link('D9','SERVO SIG');link('GND 1','SERVO GND');link('5V','SERVO VCC');
    const sample=(temp:number,dt=.02)=>run({'servo:temp':temp,'servo:signal':1,'servo:moving':1,'servo:contact':1},dt);
    const cold=sample(25),hot=sample(100);
    assert.ok(cold.servos[0].stalled&&cold.servos[0].ma>650&&hot.servos[0].ma<cold.servos[0].ma);
    const vcc=l.wires.pop()!;
    assert.ok(sample(100).charges['servo:temp']<100);
    assert.equal(sample(25).servos[0].pin,undefined);
    l.wires.push(vcc);
    assert.equal(sample(25).servos[0].pin,9);
    const burnt=sample(134.99,.5);
    assert.equal(burnt.charges['servo:burned'],1);
    assert.equal(run(burnt.charges).servos.length,0);
  });
  test(key+' 1S–4S supply loss and reconnection through a loaded buck converter',()=>{
    for(const [holder,count] of Object.entries(holderSlots)){
      const {l,link,run}=rig(key,[holder,'buck','resistor']);
      const [a,b]=terminals[holder as PowerPart];
      l.wires.push(wire(a,'BUCK IN+'),wire(b,'BUCK IN−'),wire('BUCK OUT+','R1 A'),wire('BUCK OUT−','R1 B'));
      link('GND 1','BUCK OUT−');link('A0','BUCK OUT+');
      const sample=()=>run().digital.analog?.[0]??0;
      const first=sample();
      assert.ok(count===1?first<3.7:Math.abs(first-5)<.02);
      l.parts[holder].cells=count-1;
      assert.ok(sample()<.01);
      l.parts[holder].cells=count;
      assert.equal(sample(),first);
    }
  });
  test(key+' DFPlayer USB media identity survives movement, copy gets independent media',()=>{
    const l=emptyBench();
    const usbDrive=crypto.randomUUID();
    l.parts.dfPlayer={x:0,z:0,usbDrive,usbInserted:true};
    l.parts[key]={x:-100,z:0};
    const moved=place(l,'dfPlayer',{x:30,z:0},1)!;
    assert.equal(moved.parts.dfPlayer.usbDrive,usbDrive);
    const copy=duplicateSelection(moved,['dfPlayer'])!;
    const saved=parseBench(JSON.parse(JSON.stringify(copy.layout)));
    assert.notEqual(saved.parts[copy.keys[0]].usbDrive,usbDrive);
    assert.equal(saved.parts.dfPlayer.usbDrive,usbDrive);
  });
  test(key+' LDR divider, reversed polarity and open return',()=>{
    const {l,link,run}=rig(key,['ldr','resistor']);
    l.parts.resistor.resistance=10000;
    link('5V','LDR 1');link('A0','LDR 2');l.wires.push(wire('LDR 2','R1 A'));link('GND 1','R1 B');
    const sample=(lux:number)=>{l.parts.ldr.lux=lux;return run().digital.analog?.[0]??0};
    assert.ok(sample(1)<sample(500));
    const ground=l.wires.pop()!;
    assert.ok(sample(10)>4.9);
    l.wires.push(ground);
    [l.wires[0].a,ground.a]=[ground.a,l.wires[0].a];
    assert.ok(sample(1)>sample(500));
  });
  test(key+' diode and capacitor, RC response and missing ground',()=>{
    const {l,link,run,drive}=rig(key,['diode','resistor','capacitor']);
    link('D4','DIO A');l.wires.push(wire('DIO K','R1 A'),wire('R1 B','CAP +'));link('GND 1','CAP −');
    drive.outputs=drive.driven=16;
    l.parts.resistor.resistance=1000;l.parts.capacitor.uf=100;
    let charge:Record<string,number>={};
    for(let i=0;i<100;i++)charge=run(charge,.001).charges;
    assert.ok(charge.capacitor>2.5&&charge.capacitor<3.2);
    const gnd=l.wires.pop()!;
    assert.ok(Math.abs(run(charge,.001).charges.capacitor-charge.capacitor)<.01);
    l.wires.push(gnd);
    l.wires[0].b='DIO K';l.wires[1].a='DIO A';
    assert.ok(Math.abs(run().charges.capacitor)<.01);
    l.wires[0].b='DIO A';l.wires[1].a='DIO K';
    assert.ok(run().charges.capacitor>.1);
  });
  test(key+' external undervoltage matches AVR fuse model and recovers',()=>{
    const {l,link,run}=rig(key,['batteryPair','buck']);
    l.parts[key]={...at,usb:false};
    l.wires.push(wire('PAIR +','BUCK IN+'),wire('PAIR −','BUCK IN−'));
    link('5V','BUCK OUT+');link('GND 1','BUCK OUT−');
    for(const [v,expected] of [[5,false],[2.5,true],[3.3,false],[5,false]] as const){
      l.parts.buck.setpoint=v;
      const dc=run();
      assert.equal(!!dc.digital.reset,expected,key+' at '+v);
      assert.ok(Math.abs(dc.digital.avcc!-v)<.05);
    }
  });
  test(key+' mechanical relay contact follows coil power, release and restoration',()=>{
    const {l,link,run,drive}=rig(key,['relay','resistor']);
    drive.driven=drive.outputs=8;
    link('5V','RELAY VCC');link('D3','RELAY IN');link('5V','RELAY COM');link('GND 1','R1 B');
    l.wires.push(wire('RELAY NO','R1 A'));link('GND 2','RELAY GND');
    let state:Record<string,number>={'relay:contact':0};
    function sample(){for(let i=0;i<3;i++)state=run(state).charges;return run(state).resistors[0].watts;}
    assert.ok(sample()>.1);const ground=l.wires.pop()!;
    assert.ok(sample()<.001);l.wires.push(ground);assert.ok(sample()>.1);
  });
  test(key+' active & passive buzzer output drops and recovers after supply loss',()=>{
    const {l,link,run,drive}=rig(key,['activeBuzzer','passiveBuzzer']);
    drive.driven=256;
    link('5V','ABZ +');link('D8','PBZ +');link('GND 1','ABZ −');link('GND 2','PBZ −');
    const sample=()=>buzzerStates(run(),true,{8:{hz:440,duty:.5}},(_,high)=>{
      drive.outputs=high?256:0;return run();
    }).map(b=>b.hz);
    assert.deepEqual(sample(),[2300,440]);const ground=l.wires.splice(2);
    assert.deepEqual(sample(),[0,0]);l.wires.push(...ground);assert.deepEqual(sample(),[2300,440]);
  });
}
