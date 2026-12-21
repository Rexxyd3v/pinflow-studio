import test from 'node:test';
import assert from 'node:assert/strict';
import {armCargo,pickups} from '../src/robotics/armCargo.ts';
import {armPose} from '../src/robotics/robotArm.ts';

test('each sample carton can be picked, carried, dropped and reset',()=>{
  for(const [index,base] of pickups.entries()){
    const cargo=armCargo();
    const move=(a:number,c:number,d:number)=>cargo.step(armPose([a,90,c,d]),16);
    const initial=structuredClone(cargo.boxes);
    assert.equal(move(base,0,0).held,-1);
    assert.equal(move(base,0,90).held,index);
    // Lift clear of the other cartons before sweeping sideways.
    assert.equal(move(base,135,90).held,index);
    assert.equal(move(132,135,90).held,index);
    const box=cargo.boxes[index];
    assert.ok(box.y>30);
    const x=box.x;
    assert.ok(move(132,135,0).falling);
    for(let i=0;i<32;i++)move(90,90,0);
    assert.equal(box.y,0);
    assert.equal(box.x,x);
    cargo.reset();
    assert.deepEqual(cargo.boxes,initial);
  }
});
test('the jaws must close around the carton, not above it or between boxes',()=>{
  const cargo=armCargo();
  for(const [base,elbow] of [[90,90],[78,0]]){
    cargo.step(armPose([base,90,elbow,0]),16);
    assert.equal(cargo.step(armPose([base,90,elbow,90]),16).held,-1);
  }
});
