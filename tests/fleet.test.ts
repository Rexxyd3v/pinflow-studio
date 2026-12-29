import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,type Layout} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {advanceDriveTime,fleetGeometry,initialPose,moveFleet,type VehicleStep} from '../src/robotics/robotMotion.ts';
import {carExample,driveSpeed} from '../src/robotics/car.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {trackFeedback,sampleTrack} from '../src/robotics/lineTrack.ts';

test('drive travels evenly each paint at different refresh rates without skipping collision steps',()=>{
  for(const hz of [30,60,90,120,144]){
    let total=0;
    for(let i=1;i<=hz;i++){
      advanceDriveTime(1000/hz,ms=>{assert.ok(ms>0&&ms<=10);total+=ms;});
      assert.ok(Math.abs(total-i*1000/hz)<1e-8);
    }
  }
});

const car=(key:string,x:number,z:number,linear:number,angle=0,yaw=0):VehicleStep=>
  ({key,pose:{x,z,angle},velocity:{linear,yaw}});
function setup(...cars:VehicleStep[]){
  const l=emptyBench();
  for(const c of cars)l.parts[c.key]={x:c.pose.x,z:c.pose.z};
  return l;
}
test('2WD and 4WD advance independently and ignore old parking positions and passenger parts',()=>{
  const a=car('chassisTwo',-400,0,250),b=car('chassisFour',-120,0,250);
  const layout=setup(a,b);
  layout.parts.uno={x:-400,z:0,deck:a.key};
  const next=moveFleet(layout,[a,b],2);
  const geometry=fleetGeometry(layout,[a.key,b.key]);
  assert.deepEqual(moveFleet(layout,[a,b],2,geometry),next);
  assert.equal(next.get(a.key)?.collision,false);
  assert.equal(next.get(b.key)?.collision,false);
  assert.ok(Math.abs(next.get(b.key)!.pose.x+620)<.01);
  assert.ok(Math.abs(next.get(a.key)!.pose.x+900)<.01);
});
test('Head-on collision stops both vehicles symmetrically, regardless of iteration order, and allows reversing',()=>{
  const a=car('chassisTwo',-300,0,600,Math.PI),b=car('chassisTwo2',300,0,600);
  const layout=setup(a,b);
  const next=moveFleet(layout,[a,b],1);
  assert.deepEqual(moveFleet(layout,[b,a],1),next);
  for(const [key,v] of next){
    assert.equal(v.collision,true);
    assert.equal(v.edge,false);
    assert.ok(Math.abs(v.pose.x)>=100&&Math.abs(v.pose.x)<103,key);
  }
  const back=moveFleet(layout,[a,b].map(v=>({...v,pose:next.get(v.key)!.pose,velocity:{linear:-80,yaw:0}})),.2);
  assert.ok(back.get(a.key)!.pose.x< -115&&back.get(b.key)!.pose.x>115);
  assert.ok([...back.values()].every(r=>!r.collision));
});
test('Rear impact leaves the leading car moving and a parked vehicle stays put',()=>{
  const a=car('chassisTwo',-280,0,40),b=car('chassisFour',0,0,350),c=car('chassisTwo2',0,250,0);
  const layout=setup(a,b,c);
  const next=moveFleet(layout,[a,b,c],1);
  assert.equal(next.get(b.key)!.collision,true);
  assert.equal(next.get(a.key)!.collision,false);
  assert.ok(Math.abs(next.get(a.key)!.pose.x+320)<.01);
  assert.deepEqual(next.get(c.key)!.pose,c.pose);
});
test('Stopped vehicles block followers within a synchronized step and unrelated traffic continues',()=>{
  const cars=[car('chassisTwo',-150,0,300),car('chassisTwo2',51,0,300),car('chassisTwo3',252,0,300),
    car('chassisTwo4',0,250,50,0,.7)];
  const layout=setup(...cars);
  layout.parts.batteryQuad={x:-365,z:0};
  const next=moveFleet(layout,cars,1);
  assert.deepEqual([...next.values()].map(m=>m.collision),[true,true,true,false]);
  assert.ok(Math.abs(next.get('chassisTwo4')!.pose.angle-.7)<.001);
  assert.deepEqual(next,moveFleet(layout,[...cars].reverse(),1));
});
test('Mat edge is reported only on the affected chassis',()=>{
  const cars=[car('chassisTwo',-340,0,250),car('chassisFour',320,0,90)];
  const layout=setup(...cars);
  layout.matSize='90x60';
  const next=moveFleet(layout,cars,1);
  assert.deepEqual([...next.values()].map(m=>m.edge),[true,false]);
});
test('Mounted wheels and protruding cargo collide only under their footprint',()=>{
  const a=car('chassisTwo',0,0,100);
  const l=setup(a);
  l.parts.wheel={x:-42,z:60,deck:a.key};
  l.parts.parcel={x:-110,z:82};
  const result=()=>moveFleet(l,[a],1).get(a.key)!;
  const hit=result();
  assert.ok(hit.collision&&hit.pose.x< -10);
  l.parts.wheel.hidden=true;
  assert.equal(result().collision,false);
  l.parts.parcel={x:-190,z:0};
  l.parts.uno={x:-99,z:0,deck:a.key};
  assert.ok(result().pose.x> -70);
  l.parts.uno.hidden=true;
  assert.ok(result().pose.x< -70);
});
test('Independent circuit outputs drive duplicated motor assemblies in opposite directions',()=>{
  const kit=duplicateSelection(carExample('carTwo').circuit,['chassisTwo'])!;
  const layout=parseBench(kit.layout);
  const driven=(1<<3)|(1<<4)|(1<<5)|(1<<7);
  const frames=[{key:'uno',outputs:40,driven},{key:'uno2',outputs:144,driven}];
  let charge={};
  let result;
  for(let n=0;n<15;n++){
    result=solveDC(layout,0,0,undefined,{},undefined,{},charge,.02,undefined,undefined,frames);
    charge=result.charges;
  }
  assert.equal(result!.fault,'');
  const speeds=['chassisTwo','chassisTwo2'].map(key=>driveSpeed(layout,key,
    id=>result!.devices.find(r=>r.key===id)?.rpm??0));
  assert.ok(speeds[0].linear>0&&speeds[1].linear<0,JSON.stringify(speeds));
});
test('Each set of TCRT sensors samples its own live pose',()=>{
  const l:Layout=carExample('lineCar','void setup() {} void loop() {}').circuit;
  l.parts.chassisTwo2={...l.parts.chassisTwo};
  l.parts.tcrt3={...l.parts.tcrt,deck:'chassisTwo2'};
  const first=initialPose(l,'chassisTwo'),second={...first,z:first.z+50};
  const readings:Record<string,number>={};
  trackFeedback(l,'chassisTwo',first,readings);
  trackFeedback(l,'chassisTwo2',second,readings);
  assert.equal(readings['tcrt:reflection'],sampleTrack(l,l.parts.tcrt,first));
  assert.equal(readings['tcrt3:reflection'],sampleTrack(l,l.parts.tcrt3,second));
  assert.notEqual(readings['tcrt:reflection'],readings['tcrt3:reflection']);
});
