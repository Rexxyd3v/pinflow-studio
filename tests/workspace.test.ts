import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carExample} from '../src/robotics/car.ts';
import {selectionSet,transformSelection,duplicateSelection,groupSelection} from '../src/circuit/selection.ts';
import {parseBench,emptyBench,place,placeNear,byId} from '../src/circuit/bench.ts';
import {initialPose,moveRobot} from '../src/robotics/robotMotion.ts';
import {routeSearch} from '../src/circuit/routeSearch.ts';

test('Loose LED leads can sit 0.1 mm apart, including rotated and grouped moves',()=>{
  const a=place(emptyBench(),'led',{x:0,z:0})!;
  // The pin tips are at ±7 mm with 0.255 mm radius. The lens radius is 2.52 mm.
  const b=place(a,'led2',{x:14.61,z:0})!;
  assert.ok(b);
  assert.equal(place(a,'led2',{x:14.59,z:0}),undefined);
  assert.ok(place(a,'led2',{x:9.875,z:0},1));
  assert.equal(place(a,'led2',{x:9.87,z:0},1),undefined);
  const pair=place(b,'resistor',{x:0,z:20})!;
  assert.ok(transformSelection(pair,['led','led2'],0,16.1));
  assert.equal(transformSelection(pair,['led','led2'],0,16.2),undefined);
  assert.equal(placeNear(a,'led2',{x:14,z:0})?.parts.led2.x,14.61);
  assert.equal(placeNear(a,'led2',{x:0,z:0}),undefined);
});

test('An LCD connector blocks only its actual side and moves with the flipped display',()=>{
  const l=place(emptyBench(),'lcd',{x:0,z:0})!;
  assert.ok(place(l,'led',{x:-50.1,z:10}));
  assert.equal(place(l,'led',{x:-50.1,z:-10}),undefined);
  l.parts.lcd.flipped=true;
  assert.ok(place(l,'led',{x:-50.1,z:-10}));
  assert.equal(place(l,'led',{x:50.1,z:-10}),undefined);
});

test('Distant parts, seated LEDs and bends move and restore together',()=>{
  let l=place(emptyBench(),'breadboard',{x:1300,z:-2200})!;
  l=place(l,'led',{x:1300,z:-2210.16})!;
  l.wires=[{a:'BB A1',b:'BB J1',color:'#123456',bends:[{x:1250,z:-2180}]}];
  const moved=transformSelection(l,['breadboard'],-3300,5200)!;
  const saved=parseBench(JSON.parse(JSON.stringify(moved)));
  assert.equal(saved.parts.breadboard.x,-2000);
  assert.equal(saved.parts.led.z,l.parts.led.z+5200);
  assert.deepEqual(saved.wires[0].bends,[{x:-2050,z:3020}]);
  assert.equal(place(saved,'uno',{x:-2000,z:3000}),undefined);
  assert.ok(place(saved,'uno',{x:-2150,z:3000}));
});

test('Auto routing detours around components far from the origin',()=>{
  const path=routeSearch({x:1940,z:-3000},{x:2060,z:-3000},p=>
    Math.abs(p.x-2000)<20&&Math.abs(p.z+3000)<24?1000:0)!;
  assert.ok(path.some(p=>Math.abs(p.z+3000)>=24));
});

test('Group and duplicate a wired assembly without sharing terminals',()=>{
  const circuit=carExample('carTwo').circuit;
  const all=selectionSet(circuit,['chassisTwo']);
  assert.ok(all.size>12);
  const duplicate=duplicateSelection(circuit,['chassisTwo']);
  // Both cars fit as separate assemblies when the original is moved.
  const grouped=groupSelection({...emptyBench(),parts:{uno:{x:-70,z:0},led:{x:30,z:0}},wires:[]},['uno','led']);
  assert.equal(selectionSet(grouped,['led']).size,2);
  assert.equal(selectionSet(groupSelection(grouped,['led'],true),['led']).size,1);
  const moved=transformSelection(grouped,['uno'],0,50)!;
  assert.equal(moved.parts.led.z,50);
  const copied=duplicateSelection(grouped,['led'])!;
  assert.ok(copied);
  assert.notEqual(copied.layout.parts.led.group,copied.layout.parts.led2.group);
  assert.equal(parseBench({...emptyBench(),...copied.layout,parts:{...emptyBench().parts,...copied.layout.parts}}).parts.led2.hidden,undefined);
  assert.equal(copied.layout.parts.uno.x,-70);
});
test('Duplicated breadboards remap seated component holes and internal jumpers',()=>{
  let l=place(emptyBench(),'breadboard',{x:-70,z:0})!;
  l=place(l,'led',{x:-70,z:-10.16})!;
  l.wires=[{a:'BB A1',b:'BB J1',color:'#123456'}];
  const copy=duplicateSelection(l,['breadboard'])!;
  assert.ok(copy);
  assert.equal(copy.layout.wires[1].a,'BB2 A1');
  assert.ok(copy.layout.parts.led2.holes!.every(h=>h.startsWith('BB2 ')));
  assert.ok(parseBench(copy.layout));
});
test('A moving chassis stops at an obstacle and cannot tunnel through it',()=>{
  const l=carExample('carTwo').circuit;
  l.parts.batteryQuad={x:-205,z:0};
  let pose=initialPose(l,'chassisTwo');
  const result=moveRobot(l,'chassisTwo',pose,500,0,1);
  assert.ok(result.collision);
  assert.ok(result.pose.x> -100);
  const noObstacle=carExample('carTwo').circuit;
  const run=moveRobot(noObstacle,'chassisTwo',pose,30,0,.1);
  assert.equal(run.collision,false);assert.ok(run.pose.x<pose.x);
  assert.ok(moveRobot(noObstacle,'chassisTwo',pose,0,1,.1).pose.angle>0);
});
test('Routing finds a detour around a tall obstacle',()=>{
  const path=routeSearch({x:-60,z:0},{x:60,z:0},p=>Math.abs(p.x)<20&&Math.abs(p.z)<24?1000:0)!;
  assert.ok(path.some(p=>Math.abs(p.z)>=24));
  assert.deepEqual(path[0],{x:-60,z:0});
  assert.deepEqual(path.at(-1),{x:60,z:0});
});

