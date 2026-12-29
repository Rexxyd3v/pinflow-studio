import test from 'node:test';
import assert from 'node:assert/strict';
import {circuitNotices,motionNotices} from '../src/circuit/circuitNotices.ts';

const car={key:'chassisTwo',label:'2WD #1',collision:true,atEdge:true,tethered:false};

test('Mat edge, chassis collision, arm obstruction and tether are non-electrical notices',()=>{
  const edge=motionNotices([car]);
  const obstacle=motionNotices([{...car,atEdge:false}],'Box');
  const tether=motionNotices([{...car,tethered:true}]);
  const issues=circuitNotices('','','','',[...edge,...obstacle,...tether]);
  assert.deepEqual(issues.map(n=>n.label),['Mat edge','Obstacle','Arm blocked','Tethered']);
  assert.ok(issues.every(n=>n.warning&&n.hint));
  assert.deepEqual(motionNotices([{...car,collision:false}]),[]);
});

test('An actual electrical trip or damaged driver stays visible alongside a motion warning',()=>{
  const motion=motionNotices([car,{...car,key:'chassisTwo2',label:'2WD #2',atEdge:false}]);
  assert.equal(motion[1].vehicle,'chassisTwo2');
  const issues=circuitNotices('USB fuse tripped','','Failed parts · driver',undefined,motion);
  assert.deepEqual(issues.map(n=>n.label),['Circuit fault','Failed parts','Mat edge','Obstacle']);
  assert.deepEqual(issues.map(n=>n.warning),[false,false,true,true]);
  assert.equal(circuitNotices('','','Failed parts · driver',undefined,motion)[0].label,'Failed parts');
});
