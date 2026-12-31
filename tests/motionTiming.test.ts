import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceMechanics,frameMeter,renderRatio} from '../src/circuit/scene/motionQuality.ts';
import {stepServo} from '../src/electronics/servo.ts';
import {armPose} from '../src/robotics/robotArm.ts';
import {armCargo,boxHeight} from '../src/robotics/armCargo.ts';

const pose=(jaw=0,elbow=0,base=90)=>armPose([base,90,elbow,jaw]);
const carton={x:0,z:0,y:0,vy:0,yaw:0};
test('the lower carton carries the upper one on a steady belt and brakes on reversal',()=>{
  const cargo=armCargo(),belt={x:0,z:0,turn:0,speed:55,top:60};
  cargo.configure([{...carton,y:60+boxHeight},{...carton,y:60}],[{...belt,w:151,d:33}]);
  for(let i=0;i<50;i++)cargo.step(pose(0,150),20,25,.65,[belt]);
  const [upper,base]=cargo.boxes;
  assert.ok(Math.abs(base.x-55)<.01);
  assert.ok(Math.abs(upper.x-base.x)<.01);
  assert.equal(upper.y,base.y+boxHeight);
  belt.speed=-55;
  cargo.step(pose(0,150),20,25,.65,[belt]);
  assert.ok(upper.x>base.x);
  for(let i=0;i<30;i++)cargo.step(pose(0,150),20,25,.65,[belt]);
  assert.ok(upper.x<40);
  assert.equal(upper.y,base.y+boxHeight);
});

test('changing mass while holding a parcel preserves the pose and releases overloads',()=>{
  const cargo=armCargo();
  const start={...cargo.boxes[1],massGrams:25};
  cargo.configure([start],[]);
  cargo.step(pose(),16);
  assert.equal(cargo.step(pose(90),16).held,0);
  const state=cargo.step(pose(90,125),16);
  assert.equal(state.reading.grams,25);
  assert.ok(state.reading.force>0 && state.reading.capacity>25);
  const height=cargo.boxes[0].y;
  assert.ok(height>40);
  cargo.configure([{...start,massGrams:500}],[],true);
  assert.equal(cargo.boxes[0].y,height);
  const live=cargo.step(pose(90,125),0);
  assert.equal(live.reading.grams,500);
  assert.ok(live.reading.capacity<500);
  for(let n=0;n<30;n++)cargo.step(pose(90,125),16);
  const dropped=cargo.step(pose(90,125),16);
  assert.equal(dropped.reading.held,-1);
  assert.equal(dropped.reading.release,'overload');
  assert.equal(cargo.boxes[0].y,0);
  cargo.reset();
  assert.equal(cargo.step(pose(),16).reading.release,undefined);
});
test('opening the claw differs from an obstacle impact',()=>{
  for(const obstacle of [false,true]){
    const cargo=armCargo(),b=cargo.boxes[1];
    cargo.configure([{...b}],obstacle?[{x:b.x,z:35,w:30,d:3,top:90}]:[]);
    cargo.step(pose(),16);
    assert.equal(cargo.step(pose(90),16).held,0);
    const result=obstacle?cargo.step(pose(90,0,120),16):cargo.step(pose(),16);
    assert.equal(result.reading.release,obstacle?'obstacle collision':'opened');
    assert.equal(result.reading.force,0);
  }
});
test('belt and servo travel follow elapsed time across frame and playback rates',()=>{
  for(const fps of [10,15,30,60,120])for(const rate of [.25,1,2]){
    const cargo=armCargo();
    const belt={x:0,z:0,turn:0,speed:55,top:60};
    cargo.configure([{...carton,y:60}],[{...belt,w:151,d:43}]);
    let paints=0,angle=0,elapsed=0;
    for(let f=0;f<fps;f++)advanceMechanics(1000/fps,rate,(ms,paint)=>{
      if(paint)paints++;
      assert.ok(ms<=20);
      elapsed+=ms;
      angle=stepServo(angle,180,ms);
      assert.ok(Math.abs(angle-Math.min(elapsed/2,180))<1e-6);
      cargo.step(pose(0,150),ms,25,.65,[belt]);
    });
    assert.equal(paints,fps);
    assert.ok(Math.abs(elapsed-rate*1000)<1e-6);
    assert.ok(Math.abs(cargo.boxes[0].x-rate*55)<1e-6);
    assert.ok(Math.abs(angle-Math.min(500*rate,180))<1e-6);
  }
});
test('pause redraws once and a suspended window cannot fast forward minutes of physics',()=>{
  let paints=0,time=0;
  const tick=(ms:number,paint:boolean)=>{time+=ms;if(paint)paints++;};
  advanceMechanics(500,0,tick);
  assert.equal(time,0);
  assert.equal(paints,1);
  advanceMechanics(60000,1,tick);
  assert.ok(Math.abs(time-250)<1e-6);
  assert.equal(paints,2);
});
test('stacked parcels settle bottom-up and unsupported overhangs slide to the mat',()=>{
  for(const dx of [0,24]){
    const cargo=armCargo();
    cargo.configure([{...carton,x:dx,y:boxHeight+15},{...carton}],[]);
    for(let n=0;n<100;n++)cargo.step(pose(0,150),16);
    assert.equal(cargo.boxes[1].y,0);
    assert.equal(cargo.boxes[0].y,dx?0:boxHeight);
    if(dx)assert.ok(cargo.boxes[0].x>=32);
  }
});
test('FPS uses rendered frames, detects idle and quality limits respect the display',()=>{
  const meter=frameMeter();
  for(let i=0;i<=60;i++)meter.record(1000*i/60);
  assert.equal(meter.fps(1000),60);
  assert.equal(meter.fps(1650),0);
  assert.equal(renderRatio('auto',2,1.25),1.25);
  assert.equal(renderRatio('high',2,1.25),2);
  assert.equal(renderRatio('performance',2,1.25),.8);
  assert.ok(renderRatio('performance',1,.45)<=.45);
});
