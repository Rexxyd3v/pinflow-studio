import test from 'node:test';
import assert from 'node:assert/strict';
import {armCargo} from '../src/robotics/armCargo.ts';
import {armPose} from '../src/robotics/robotArm.ts';
import {advanceMotor} from '../src/electronics/powerParts.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {advanceWater,irrigationExample,reserveMl} from '../src/circuit/irrigation.ts';
import {emptyBench} from '../src/circuit/bench.ts';
import {debugCircuit} from '../src/circuit/debugCircuit.ts';
import {buildAdvice,unlistedLibraries} from '../src/editor/buildAdvice.ts';
import {RadioNetwork,packet} from '../src/preview/radio/radio.ts';

test('drop under gravity is independent of frame subdivision',()=>{
  const drop=(steps:number)=>{
    const cargo=armCargo();
    cargo.configure([{x:0,z:0,y:100,yaw:0,vy:0}],[]);
    for(let i=0;i<steps;i++)cargo.step(armPose([90,90,0,0]),100/steps);
    return cargo.boxes[0].y;
  };
  assert.ok(Math.abs(drop(1)-50.95)<1e-6);
  assert.ok(Math.abs(drop(1)-drop(10))<1e-6);
});

test('friction changes sign at motor reversal within a physics step',()=>{
  const run=(steps:number)=>{
    let rpm=10;
    for(let i=0;i<steps;i++)rpm=advanceMotor({key:'m',kind:'ttMotor',volts:-5,ma:-1000,issue:''},
      {'m:rpm':rpm},.04/steps,0,true);
    return rpm;
  };
  assert.ok(run(1)<0&&Math.abs(run(1)-run(4))<1e-6);
});

test('two pumps share a draining tank without inventing water or banking overflow',()=>{
  const l=irrigationExample();
  const r=solveDC(l).devices.find(d=>d.kind==='waterPump')!;
  l.parts.waterTank.waterMl=reserveMl+9;
  l.parts.waterPump2={...l.parts.waterPump};
  l.parts.waterHose2={...l.parts.waterHose,pumpId:'waterPump2',outletId:undefined};
  const pumps=[r,{...r,key:'waterPump2'}];
  for(const readings of [pumps,pumps.slice().reverse()]){
    const carry=new Map();let spill=0;
    const next=advanceWater(l,readings,1,carry,(_,n)=>spill+=n);
    assert.equal(next.parts.waterTank.waterMl,reserveMl);
    assert.ok(spill===4||spill===5);
    assert.equal(next.parts.basil.soilMoisture!+spill,24);
    assert.ok([...carry.values()].every(v=>v===0));
  }
});

test('powered DHT signal must reach a separate net',()=>{
  const l=emptyBench();
  l.parts.uno={x:0,z:0};l.parts.dhtBlue={x:100,z:0};
  l.wires=['GND','5V'].map((a,i)=>({a,b:'DHT11 '+(i?'VCC':'GND'),color:'#000000'}));
  const issues=()=>debugCircuit(l,solveDC(l)).filter(f=>f.part==='dhtBlue');
  assert.deepEqual(issues()[0].pins,['DHT11 DOUT']);
  l.wires.push({a:'D4',b:'DHT11 DOUT',color:'#000000'});
  assert.deepEqual(issues(),[]);
});

test('disconnect removes pending drive without consuming unrelated packets',async()=>{
  const air=new RadioNetwork();air.add('a','rover');
  air.receive('a',packet('ap|Lab|12345678'));air.receive('a',packet('listen|80'));
  assert.ok(air.connectWifi('Lab','12345678'));
  const d=air.devices.get('a')!;
  d.send('other');
  const before=d.queue.slice();
  const response=air.request('http://192.168.4.1/drive?dir=L','POST');
  assert.equal(d.queue.length,before.length+1);
  air.disconnectWifi();
  assert.equal((await response).status,503);
  assert.deepEqual(d.queue,before);
});

test('missing library hints exclude installed and SDK headers',()=>{
  assert.deepEqual(unlistedLibraries(['Ultrasonic.h','Wire.h','HX711.h','Ultrasonic.h','local.h'],['HX711.h']),['Ultrasonic.h']);
  assert.match(buildAdvice('undefined reference to loop')!.message,/linker/);
});
