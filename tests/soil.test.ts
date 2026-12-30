import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {emptyBench,insertProbe,dropSoilKit,parseBench,editProbe,getSockets,soilAnchor,
  removePart,place,worldPoint,localPoint,contactBoxes,rainExample} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {probeParts,soilHeight} from '../src/electronics/sensors.ts';
import {probePaths,probeObstacles,poseProbe,probeHead,leadPair} from '../src/circuit/scene/probeCable.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {lightOffset,roomLight} from '../src/circuit/scene/roomLight.ts';
import {daylight,lightPresets,sunlight,sunset,validRoom} from '../src/circuit/room.ts';

function bench(){
  const l=emptyBench();
  l.parts.uno={x:-200,z:0};
  l.parts.basil={x:100,z:10,soilMoisture:80};
  l.parts.soilProbe={x:-40,z:0,sense:[12,60]};
  l.wires=[['5V','VCC'],['GND 1','GND'],['A0','AO'],['D2','DO']]
    .map(([a,p])=>({a,b:'FC28 '+p,color:'#ffffff'}));
  return l;
}
const seat=()=>insertProbe(bench(),'soilProbe','basil',{x:80,z:12})!;

test('FC-28 uses soil moisture only while seated, preserving the board pins and trip point',()=>{
  const l=seat();
  assert.deepEqual(getSockets(l),getSockets(bench()));
  assert.equal(contactBoxes('soilProbe',l.parts.soilProbe).length,2);
  for(const wet of [0,59,60,80,100]){
    l.parts.basil.soilMoisture=wet;
    const dc=solveDC(parseBench(JSON.parse(JSON.stringify(l))));
    assert.equal(dc.fault,'');
    assert.deepEqual(dc.sensorReadings[0].values,[wet,60]);
    assert.equal(dc.sensorReadings[0].detected,wet>=60);
    assert.ok(Math.abs(dc.digital.analog![0]-5*(1-wet/100))<.001);
    assert.equal(dc.digital.nets.find(n=>n.pins.includes(2))?.level,wet<60);
  }
  const pull=editProbe(l,'soilProbe',{probeOffset:{x:10,z:25}})!;
  assert.equal(pull.parts.soilProbe.soilSeat,undefined);
  assert.deepEqual(solveDC(pull).sensorReadings[0].values,[12,60]);
  const removed=parseBench(removePart(l,'basil'));
  assert.equal(removed.parts.soilProbe.soilSeat,undefined);
  assert.deepEqual(removed.wires,l.wires);
  assert.deepEqual(solveDC(removed).sensorReadings[0].values,[12,60]);
});

test('Kit drop, rim and stem clearance, separation and safe removal',()=>{
  const l=rainExample(),p=l.parts.basil;
  const drop=(dx:number)=>dropSoilKit(l,'soilProbe','basil',{x:p.x+dx,z:p.z});
  assert.equal(drop(46),undefined);
  for(const dx of [0,23,-42]){
    const placed=parseBench(drop(dx)!);
    const at=placed.parts.soilProbe.soilSeat!;
    assert.ok(Math.hypot(at.x,at.z)>=16&&Math.hypot(at.x,at.z)<=31);
    assert.equal(dropSoilKit(placed,'soilProbe2','basil',{x:p.x+dx,z:p.z}),undefined);
    const pulled=editProbe(placed,'soilProbe',{probeOffset:undefined})!;
    assert.equal(parseBench(pulled).parts.soilProbe.soilSeat,undefined);
  }
  const corrupt=seat();
  corrupt.parts.soilProbe.soilSeat!.pot='uno';
  assert.throws(()=>parseBench(corrupt));
  const wet=seat();wet.parts.basil.soilMoisture=101;
  assert.throws(()=>parseBench(wet));
});

test('The pot carries its fork when moved, rotated and copied. The controller stays put',()=>{
  const l=seat();
  const moved=place(l,'basil',{x:185,z:35},1)!;
  assert.deepEqual(moved.parts.soilProbe,l.parts.soilProbe);
  const local=localPoint(moved.parts.soilProbe,worldPoint(moved.parts.basil,moved.parts.soilProbe.soilSeat!));
  assert.deepEqual(soilAnchor(moved,'soilProbe'),{...local,height:soilHeight});
  const copy=duplicateSelection(l,['basil','soilProbe'])!;
  const copied=parseBench(copy.layout);
  assert.equal(copied.parts.soilProbe2.soilSeat?.pot,'basil2');
  assert.equal(copied.parts.basil2.soilMoisture,80);
});

test('Inserted tines reach 42 mm below soil, with both leads attached and above the rim',()=>{
  const l=seat(),base=l.parts.soilProbe;
  const group=new T.Group(),head=new T.Group(),pair=new T.Group();
  head.name=probeHead;pair.name=leadPair;pair.add(new T.Mesh(),new T.Mesh());group.add(head,pair);
  const origin=probeParts('soilProbe',{});
  for(const turn of [0,1,2,3]){
    base.turn=turn;
    const pos=soilAnchor(l,'soilProbe')!,obs=probeObstacles(l,'soilProbe');
    const route=probePaths('soilProbe',base,obs,pos);
    poseProbe(group,'soilProbe',base,obs,pos);
    const tip=head.localToWorld(new T.Vector3(origin.x,3.79,origin.z+64));
    assert.ok(tip.distanceTo(new T.Vector3(pos.x,pos.height-42,pos.z))<1e-5);
    for(const [i,path] of route.paths.entries()){
      const wire=head.localToWorld(new T.Vector3(origin.x+(i?1.27:-1.27),3.79,origin.z-11.71));
      assert.ok(wire.distanceTo(path[0])<.01);
      const rim=obs.find(o=>o.round)!;
      for(const pt of path){
        if(Math.hypot(pt.x-rim.x,pt.z-rim.z)<=rim.w)assert.ok(pt.y>rim.top);
      }
    }
  }
  poseProbe(group,'soilProbe',{});
  assert.equal(head.position.length(),0);
  assert.equal(head.rotation.x,0);
});

test('Window light retains azimuth, gives longer evening shadows and resets fully',()=>{
  const scene=new T.Scene(),key=new T.DirectionalLight(),set=roomLight(scene,key);
  key.target.position.set(110,0,-3);
  for(const lighting of Object.values(lightPresets)){
    const l=rainExample();l.physics!.room!.lighting=lighting;
    assert.deepEqual(parseBench(JSON.parse(JSON.stringify(l))).physics!.room!.lighting,lighting);
    set(lighting);
    assert.ok(key.position.clone().sub(key.target.position).distanceTo(lightOffset(lighting))<1e-5);
  }
  const length=(l:typeof sunlight)=>{const v=lightOffset(l);return Math.hypot(v.x,v.z)/v.y};
  assert.ok(length(sunset)>length(sunlight)&&length(sunlight)>length(daylight));
  set({...sunlight,direction:180});assert.ok(key.position.x>key.target.position.x);
  set({...sunlight,direction:0});assert.ok(key.position.x<key.target.position.x);
  set();assert.equal(key.intensity,2);
  assert.equal(validRoom({lighting:{...sunlight,direction:361}}),false);
});
