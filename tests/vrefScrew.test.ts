import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Ray,Vector3} from 'three';
import {dialRotation,screwHit,turnScrew} from '../src/circuit/scene/vrefScrew.ts';

test('A4988 screw picks the recessed center and the rim on a rotated carrier',()=>{
  const carrier=new Group(),screw=new Group();
  carrier.position.set(-20.32,8.04,-1.27);
  carrier.rotation.y=-Math.PI/2;
  carrier.add(screw);
  screw.position.set(.36,5.41,6.21);
  screw.rotation.y=dialRotation(16);
  const rayAt=(dx:number)=>new Ray(new Vector3(-26.53+dx,13.68,-.91).add(new Vector3(0,50,20)),new Vector3(0,-50,-20).normalize());
  const center=screwHit(screw,rayAt(0),12);
  assert.ok(center);
  assert.equal(center.angle,undefined);
  assert.ok(Math.abs(screwHit(screw,rayAt(1.3),12)!.angle!)<1e-8);
  assert.equal(screwHit(screw,rayAt(3),12),undefined);
  assert.equal(screwHit(screw,rayAt(1),2)?.angle,undefined);
});

test('VREF turns follow the cursor across the angle wrap and stop at the end limits',()=>{
  const rad=(deg:number)=>deg*Math.PI/180;
  const drag={center:new Vector3(),angle:rad(170),value:50};
  const move=(deg:number)=>turnScrew(drag,new Vector3(Math.cos(rad(deg)),0,Math.sin(rad(deg))));
  assert.ok(Math.abs(move(-162)-60)<1e-8);
  assert.ok(Math.abs(dialRotation(drag.value)-rad(-28))<1e-8);
  assert.equal(move(-20),100);
  assert.ok(Math.abs(move(-48)-90)<1e-8);
  move(-168);
  assert.equal(move(50),0);
  turnScrew(drag,new Vector3());
  assert.equal(move(-130),0);
});
