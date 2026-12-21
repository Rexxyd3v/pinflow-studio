import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeArm} from '../src/robotics/armRig.ts';
import {Group,Vector3} from 'three';
import {stackPart,place,removePart,parseBench,topOf,emptyBench,getSockets,byId,socketPoint,rotatePart,jumperSeat} from '../src/circuit/bench.ts';
import {duplicateSelection,transformSelection} from '../src/circuit/selection.ts';
import {armCargo,boxHeight} from '../src/robotics/armCargo.ts';
import {armPose,armCircuit,pedestal} from '../src/robotics/robotArm.ts';
import {flatRouter} from '../src/circuit/flatWires.ts';
const zero={x:0,z:0};
test('The arm animates the editable scene carton, releases it and resets its pose',()=>{
  const template=new Group(),horn=new Group();
  horn.name='ServoHorn';template.add(horn);
  const rig=makeArm(template),layout=armCircuit();
  rig.root.position.set(pedestal.x,0,pedestal.z);
  const groups={parcel:new Group(),parcel2:new Group(),parcel3:new Group()};
  const move=(base:number,elbow:number,grip:number)=>{
    const angles=[base,90,elbow,grip];
    for(let n=0;n<35;n++)rig.update(angles,layout,16,groups);
  };
  const box=groups.parcel2.position;
  move(90,0,0);
  const home=box.clone();
  move(90,0,90);move(90,135,90);
  assert.ok(box.y>boxHeight);
  move(133,135,90);
  assert.ok(box.z>home.z+70);
  const z=box.z;
  move(133,135,0);
  assert.equal(box.y,0);assert.equal(box.z,z);
  rig.reset();move(90,90,0);
  assert.ok(box.distanceTo(home)<.001);
  rig.dispose();
});
test('Cargo is editable, stackable and saved. No moving neighbouring parts',()=>{
  const layout=armCircuit();
  const p=layout.parts.parcel;
  const next=stackPart(layout,'parcel2','parcel',p)!;
  const third=stackPart(next,'parcel3','parcel2',p)!;
  assert.equal(third.parts.parcel3.rise,boxHeight*2);
  assert.equal(stackPart(third,'parcel','parcel3',p),undefined);
  assert.deepEqual(third.parts.parcel,p);
  const reopened=parseBench(JSON.parse(JSON.stringify(third)));
  const reduced=removePart(reopened,'parcel2');
  assert.equal(reduced.parts.parcel3.support,'parcel');
  assert.equal(reduced.parts.parcel3.rise,boxHeight);
  const moved=transformSelection(reduced,['parcel'],-20,0)!;
  assert.equal(moved.parts.parcel3.x,p.x-20);
  assert.equal(rotatePart(moved,'parcel3')!.parts.parcel3.rise,boxHeight);
  const invalid=structuredClone(third);invalid.parts.parcel2.rise=-10;
  assert.throws(()=>parseBench(invalid));
  const copies=duplicateSelection(reduced,['parcel'])!;
  assert.ok(copies);
});
test('Stacked breadboard raises mounted parts and pin anchors, with no phantom connection',()=>{
  const lower=place(emptyBench(),'parcel',zero)!;
  const stacked=stackPart(lower,'breadboard','parcel',zero)!;
  const result=place(stacked,'led',{x:1.27,z:-10.16})!;
  assert.equal(result.parts.led.rise,boxHeight);
  getSockets(result);
  const socket=byId.get('BB C9')!;
  assert.equal(socketPoint(result.parts.breadboard,socket).y,socket.y+boxHeight);
  assert.equal(result.wires.length,0);
  parseBench(result);
  const off=removePart(result,'parcel');
  assert.equal(off.parts.led.rise,undefined);parseBench(off);
});
test('A low lateral sweep hits a second carton rather than pushing it away',()=>{
  const cargo=armCargo();
  const step=(a:number,d:number)=>cargo.step(armPose([a,90,0,d]),16);
  const centre={...cargo.boxes[1]};
  step(66,0);assert.equal(step(66,90).held,0);
  assert.equal(step(114,90).held,-1);
  assert.deepEqual(cargo.boxes[1],centre);
  assert.ok(cargo.boxes[0].z<centre.z);
});
test('Released boxes settle on component tops and do not sink into them',()=>{
  const c=armCargo();
  c.configure([{...zero,y:130,yaw:0,vy:0}],[{...zero,w:30,d:20,top:16}]);
  for(let i=0;i<30;i++)c.step(armPose([90,90,90,0]),16);
  assert.equal(c.boxes[0].y,16);assert.equal(c.boxes[0].vy,0);
});
test('Side-entry buck leads exit along the plug then roll upwards',()=>{
  const l=armCircuit();getSockets(l);
  const wire=l.wires.find(w=>w.a==='BUCK OUT+')!;
  const socket=byId.get(wire.a)!;
  const {x,y,z,direction}=jumperSeat(l.parts.buck,socket);
  const dir=new Vector3(direction.x,direction.y,direction.z);
  const a=new Vector3(x,y,z).addScaledVector(dir,13.4);
  for(const raised of [false,true]){
    const {points}=flatRouter(l)(wire,a,a.clone().addScaledVector(dir,-60),raised);
    assert.ok(points[1].clone().sub(a).normalize().dot(dir)>.99);
    assert.ok(points[6].y>points[1].y+3);
    for(let i=1;i<7;i++){
      const v=points[i].clone().sub(points[i-1]).normalize();
      const w=points[i+1].clone().sub(points[i]).normalize();
      assert.ok(v.dot(w)>.8);
    }
  }
});
test('Raised and flat jumper routes clear cartons and previously reserved crossings',()=>{
  const layout=place(emptyBench(),'parcel',zero)!;
  for(const raised of [false,true]){
    const route=flatRouter(layout),wire={a:'',b:'',bends:[zero],color:'red'};
    const a=route(wire,new Vector3(-70,12,0),new Vector3(70,12,0),raised);
    const b=route(wire,new Vector3(0,12,-70),new Vector3(0,12,70),raised);
    const first=a.points[a.knots[0]],second=b.points[b.knots[0]];
    assert.ok(first.y>topOf('parcel',zero)+.74);assert.ok(second.y-first.y>1.47);
  }
});
