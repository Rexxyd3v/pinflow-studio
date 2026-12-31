import test from 'node:test';
import assert from 'node:assert/strict';
import {armCargo,pickups} from '../src/robotics/armCargo.ts';
import {armPose} from '../src/robotics/robotArm.ts';
import {belt,carton} from '../src/robotics/conveyor.ts';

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

test('visible closed finger pads grip a slightly off-centre carton without snapping it',()=>{
  const cargo=armCargo();
  const pose=armPose([90,90,0,0]);
  const tipX=-(72-pose.cx),tipZ=0,tipY=pose.cy-28.6;
  const box={x:tipX+4,z:tipZ+4,y:tipY-27,yaw:0,vy:0};
  cargo.configure([box],[{x:box.x,z:box.z,w:30,d:30,top:box.y}]);
  assert.equal(cargo.step(pose,16).held,-1); // open jaws
  const caught=cargo.step(armPose([90,90,0,90]),16);
  assert.equal(caught.held,0);
  assert.ok(Math.abs(cargo.boxes[0].x-box.x)<1e-6);
  assert.ok(Math.abs(cargo.boxes[0].z-box.z)<1e-6);
});

test('the conveyor pick pose catches a carton at the belt height when the claw closes',()=>{
  const cargo=armCargo();
  const box={x:-172,z:0,y:60,yaw:0,vy:0};
  cargo.configure([box],[{x:box.x,z:box.z,w:150,d:33,top:60}]);
  assert.equal(cargo.step(armPose([90,118,104,0]),16).held,-1);
  assert.equal(cargo.step(armPose([90,118,104,90]),16).held,0);
  assert.equal(cargo.boxes[0].y,60);
});

test('the station lifts the leading carton out of a touching queue without dragging its neighbour',()=>{
  const cargo=armCargo();
  const drive={x:-287,z:0,top:belt.height,speed:55,turn:0};
  const cartons=[60,-23,-106].map(x=>({x:drive.x+x,z:0,y:belt.height,yaw:0,vy:0}));
  cargo.configure(cartons,[{x:drive.x,z:0,w:151,d:43,top:belt.height}]);
  for(let n=0;n<144;n++)cargo.step(armPose([90,118,170,0]),20,25,.65,[drive]);
  const [first,next]=cargo.boxes,waiting=next.x;
  assert.equal(first.x-next.x,carton.length);
  const move=(elbow:number,jaw:number)=>cargo.step(armPose([90,118,elbow,jaw]),20);
  for(let jaw=0;jaw<=90;jaw+=10)move(104,jaw);
  for(let elbow=105;elbow<=170;elbow++){
    // The renderer can sample the same 1° servo command several times.
    for(let frame=0;frame<3;frame++)
      assert.equal(move(elbow,90).held,0,'lost the first carton at elbow '+elbow+' frame '+frame);
    assert.ok(first.x-next.x>=carton.length-.01);
    assert.equal(next.x,waiting);
    assert.equal(next.y,belt.height);
  }
  assert.ok(first.y>belt.height+30);
  assert.equal(move(170,0).held,-1);
});

test('the belt supports a carton while the gripper builds pressure across frames',()=>{
  const heights:number[]=[];
  for(const ms of [8,16,20,33,50]){
    const cargo=armCargo();
    cargo.configure([{x:-172,z:0,y:60,yaw:0,vy:0}],[{x:-287,z:0,w:151,d:43,top:60}]);
    const step=(jaw:number,elbow=104)=>cargo.step(armPose([90,118,elbow,jaw]),ms);
    step(0);
    // Stop just past contact for one frame, then finish closing.
    for(let angle=0;angle<=90;angle+=.05){
      const state=step(angle);
      if(state.held>=0){assert.equal(state.slip,0);break;}
    }
    assert.equal(step(90).held,0);
    assert.equal(step(90,160).held,0);
    heights.push(cargo.boxes[0].y);
  }
  assert.ok(Math.min(...heights)>85);
  assert.ok(Math.max(...heights)-Math.min(...heights)<.01);
});

test('a closed claw cannot acquire a new box by sweeping into it',()=>{
  const cargo=armCargo();
  cargo.step(armPose([90,90,90,0]),16);
  cargo.step(armPose([90,90,90,90]),16);
  assert.equal(cargo.step(armPose([90,90,0,90]),16).held,-1);
  cargo.step(armPose([90,90,0,0]),16);
  assert.equal(cargo.step(armPose([90,90,0,90]),16).held,1);
});

test('an individual mass override governs grip and a slipped carton stays released',()=>{
  const cargo=armCargo();
  cargo.configure([{...cargo.boxes[1],massGrams:500}],[]);
  const step=(jaw:number)=>cargo.step(armPose([90,90,0,jaw]),16,25);
  step(0);
  for(let i=0;i<30;i++)step(90);
  assert.equal(step(90).held,-1);
  assert.equal(cargo.boxes[0].y,0);
  assert.deepEqual(step(90).loads,[0,0,0,0]);
});
