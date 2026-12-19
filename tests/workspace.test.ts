import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carExample} from '../src/car.ts';
import {selectionSet,transformSelection,duplicateSelection,groupSelection} from '../src/selection.ts';
import {parseBench,emptyBench,place,byId} from '../src/bench.ts';
import {initialPose,moveRobot} from '../src/robotMotion.ts';
import {routeSearch} from '../src/routeSearch.ts';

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

