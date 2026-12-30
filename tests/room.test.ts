import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {emptyBench,rainExample,parseBench,getSockets} from '../src/circuit/bench.ts';
import {daylight,night,roomLux,validRoom} from '../src/circuit/room.ts';
import {roomLight} from '../src/circuit/scene/roomLight.ts';
import {sensorValues} from '../src/electronics/sensors.ts';
import {rainModel} from '../src/circuit/scene/rain.ts';
import {statusLevels} from '../src/circuit/scene/indicatorLights.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('Rain garden uses the Uno A0 and D2 electrical nets, including at the comparator threshold',()=>{
  const layout=parseBench(JSON.parse(JSON.stringify(rainExample())));
  assert.ok(layout.parts.basil);
  assert.equal(getSockets(layout).some(s=>s.part==='basil'),false);
  layout.parts.rainPlate.sense=[31,65];
  for(const wet of [0,64,65,85,100,0]){
    layout.physics!.room!.rain=wet;
    const dc=solveDC(layout);
    assert.equal(dc.fault,'');
    assert.equal(dc.sensorReadings[0].enabled,true);
    assert.equal(dc.sensorReadings[0].detected,wet>=65);
    const lamps=statusLevels(dc.sensorReadings[0],true);
    assert.ok(lamps.power>0);
    assert.equal(lamps.signal>0,wet>=65);
    assert.ok(Math.abs(dc.digital.analog![0]-5*(1-wet/100))<.001);
    assert.equal(dc.digital.nets.find(n=>n.pins.includes(2))?.level,wet<65);
  }
  delete layout.physics!.room;
  assert.deepEqual(solveDC(layout).sensorReadings[0].values,[31,65]);
  layout.wires.shift();
  assert.equal(solveDC(layout).sensorReadings[0].enabled,false);
});

test('Water follows the FC-37 probe, loops smoothly and can remain still while wet',()=>{
  const head=new T.Group(),water=rainModel(head);
  water.set(0,false);assert.equal(water.root.visible,false);
  water.set(85,true);assert.ok(water.root.visible&&water.spray.visible);
  const pose=(time:number)=>{
    water.move(time);return Array.from(water.spray.geometry.attributes.position.array);
  };
  const start=pose(.25);
  assert.notDeepEqual(pose(.31),start);
  assert.deepEqual(pose(12.25),start);
  const at=water.root.getWorldPosition(new T.Vector3());
  head.position.x+=17;
  assert.equal(water.root.getWorldPosition(new T.Vector3()).x,at.x+17);
  water.set(85,false);assert.ok(water.root.visible&&!water.spray.visible);
  water.set(0,false);assert.ok(!water.root.visible);
});

test('Room air reaches the timed DHT11 pin, with independent humidity and local fallback',()=>{
  const layout=emptyBench();
  layout.parts.uno={x:-64,z:0};
  layout.parts.dhtBlue={x:15,z:0,sense:[19,61]};
  layout.wires=[['5V','VCC'],['GND 1','GND'],['D4','DOUT']].map(([a,pin])=>({a,b:'DHT11 '+pin,color:'#eeeeee'}));
  layout.physics={room:{temperature:33}};
  const read=()=>solveDC(layout).digital.sensors?.find(s=>s.pin===4)?.values;
  assert.deepEqual(read(),[33,61]);
  layout.physics.room={lighting:night};
  assert.deepEqual(read(),[19,61]);
});

test('Air temperature overrides only the temperature channel and never alters local calibration',()=>{
  for(const temperature of [0,23,50]){
    for(const kind of ['dhtBlue','dhtWhite','dallas','motionImu'] as const){
      const saved=sensorValues(kind,{});
      const index=kind==='motionImu'?5:0;
      const target=[...saved];target[index]=temperature;
      assert.deepEqual(sensorValues(kind,{sense:saved},{temperature}),target);
      assert.deepEqual(saved,sensorValues(kind,{}));
    }
    assert.deepEqual(sensorValues('soilProbe',{sense:[41,42]},{temperature,rain:100}),[41,42]);
  }
});

test('Room data survives saving, invalid and out-of-range settings are rejected',()=>{
  const layout=rainExample();
  assert.deepEqual(parseBench(JSON.parse(JSON.stringify(layout))).physics,layout.physics);
  for(const room of [{temperature:51},{temperature:-1},{rain:101},{rain:NaN},
    {lighting:{...daylight,tint:'red'}},{lighting:{...night,kelvin:9001}},
    {lighting:{...night,direct:-1}},{lighting:{...night,intensity:0}},{lighting:{...night,ambient:151}}]){
    assert.equal(validRoom(room),false);
    assert.throws(()=>parseBench({...layout,physics:{room}}));
  }
  assert.equal(roomLux({light:42}),42);
  assert.equal(roomLux(),undefined);
});

test('Light controls change rendering and LDR response independently of air temperature',()=>{
  const scene=new T.Scene(),key=new T.DirectionalLight(),set=roomLight(scene,key);
  const floor=set().getHex(),white=key.color.getHex(),day=key.intensity,sky=scene.environmentIntensity;
  set({...daylight,ambient:30});
  assert.ok(scene.environmentIntensity<sky);assert.equal(key.intensity,day);
  set({...daylight,direct:50});
  assert.equal(key.intensity,day/2);assert.equal(scene.environmentIntensity,sky);
  set({...daylight,intensity:60});
  assert.ok(key.intensity<day&&scene.environmentIntensity<sky);
  set({...daylight,kelvin:2500});assert.ok(key.color.r>key.color.b);
  set({...daylight,kelvin:9000});assert.ok(key.color.b>key.color.r);
  set({...daylight,tint:'#ff2200'});assert.notEqual(key.color.getHex(),white);
  assert.notEqual(set(night).getHex(),floor);
  assert.equal(set().getHex(),floor);assert.equal(key.color.getHex(),white);
  const layout=emptyBench();layout.parts.ldr={x:0,z:0,lux:17};
  const read=(lighting:typeof night,temperature=23)=>{
    layout.physics={room:{lighting,temperature}};
    return solveDC(layout).devices.find(x=>x.kind==='ldr')!.ohms!;
  };
  assert.ok(read(night)>read(daylight));
  assert.equal(read(night,50),read(night,0));
});