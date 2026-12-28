import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cameraKit,emptyBench,getSockets,jumperSeat,removePart} from '../src/circuit/bench.ts';
import {carrierLamp,indicatorColor,lampName,statusLevels} from '../src/circuit/scene/indicatorLights.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {sensors} from '../src/electronics/sensors.ts';

test('Indicator materials from the actual board exports resolve to lamp colors',()=>{
  for(const asset of ['arduino-nano','esp32-cam','esp32-devkit-v1','esp32-wroom-32u','nodemcu-32s',
    'dfplayer-mini','l9110s','relay-srd','buck-lm2596']){
    const bytes=readFileSync('PinFlow-3D/'+asset+'.glb');
    const glb=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    const names=glb.materials.map((m:{name:string})=>m.name).filter((n:string)=>/lamp|indicator|lens|LED/i.test(n));
    assert.ok(names.length,asset);
    for(const name of names)assert.ok(indicatorColor(lampName(name),asset),asset+' '+name);
  }
});

test('Nano power and serial lights are independent of D13',()=>{
  const l=emptyBench();
  l.parts.nano={x:0,z:0,gpio:{13:'low'}};
  const r=solveDC(l).esp[0];
  assert.ok(carrierLamp(lampName('Power lamp.001'),r,false,false));
  assert.equal(carrierLamp('D13 lamp',r,false,false),false);
  assert.equal(carrierLamp('TX lamp',r,true,false),true);
  assert.equal(carrierLamp('RX lamp',r,true,false),false);
  assert.equal(carrierLamp('RX lamp',r,false,true),true);
  l.parts.nano.gpio={13:'high'};
  assert.ok(carrierLamp('D13 lamp',solveDC(l).esp[0],false,false));
});

test('ESP32-CAM flash and rear status follow GPIO4 and active-low GPIO33 independently',()=>{
  const l=cameraKit();
  for(const flash of [false,true])for(const red of [false,true]){
    l.parts.espCam.gpio={4:flash?'high':'low',33:red?'low':'high'};
    const r=solveDC(l).esp[0];
    assert.equal(carrierLamp('Camera status lamp',r,false,false),red);
    assert.equal(carrierLamp('Flash lamp',r,false,false),flash);
  }
  const off=solveDC(removePart(l,'camMb')).esp[0];
  for(const name of ['Camera status lamp','Flash lamp'])assert.equal(carrierLamp(name,off,false,false),false);
});

test('Module lamps follow supply, comparator polarity, stop and disconnected ground',()=>{
  for(const kind of ['gasSmoke','gasAir','soundMic','flame','soilProbe','rainPlate','hallSwitch','obstacle'] as const){
    const l=emptyBench(),id=sensors[kind].id;
    l.parts.uno={x:-100,z:0};
    l.parts[kind]={x:0,z:0};
    l.wires.push({a:'5V',b:id+' VCC',color:'#ee1122'},{a:'GND 1',b:id+' GND',color:'#111111'});
    for(const active of [false,true,false,true]){
      l.parts[kind].sense=kind==='hallSwitch'?[Number(active)]:kind==='obstacle'?[active?3:25,12]:[active?80:10,50];
      const r=solveDC(l).sensorReadings[0],level=statusLevels(r,true);
      assert.ok(level.power>.98,kind);
      assert.equal(level.signal>.98,active,kind);
      assert.deepEqual(statusLevels(r,false),{power:0,signal:0},kind);
    }
    l.wires.pop();
    assert.deepEqual(statusLevels(solveDC(l).sensorReadings[0],true),{power:0,signal:0},kind);
  }
});

test('Wired probes and joystick keep horizontal plug seats through all rotations',()=>{
  for(const k of ['soilProbe','rainPlate','joystick'] as const)for(const turn of [0,1,2,3]){
    const l=emptyBench();
    l.parts[k]={x:0,z:0,turn};
    const sockets=getSockets(l).filter(s=>s.part===k);
    assert.equal(sockets.length,sensors[k].pins.length);
    for(const socket of sockets){
      const seat=jumperSeat(l.parts[k],socket);
      assert.ok(seat.female);
      assert.equal(seat.direction.y,0);
      const distance=seat.x*seat.direction.x+seat.z*seat.direction.z;
      assert.ok(Math.abs(distance-(sensors[k].length/2-6.7))<.01);
    }
  }
});
