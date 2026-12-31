import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,getSockets,rotatePart,isScrewTerminal,localPoint,parseBench,stackPart,worldPoint,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {createDrops} from '../src/robotics/conveyorDrops.ts';
import {belt,beltSpeed,convey,type BeltLoad} from '../src/robotics/conveyor.ts';

const example=()=>parseBench(JSON.parse(readFileSync(new URL('../examples/Conveyor-belt.pinflow.json',import.meta.url),'utf8')).circuit);
function motor(l:Layout,high=0,outputs=0){
  let result=solveDC(l,high,outputs);
  for(let i=0;i<75;i++)result=solveDC(l,high,outputs,undefined,undefined,undefined,{},result.charges,.02);
  return result.devices.find(d=>d.key==='conveyor')!;
}

test('Conveyor sample uses the DC network, supports reversed polarity and responds to load',()=>{
  const l=example();
  assert.ok(isScrewTerminal('BELT +')&&isScrewTerminal('BELT −'));
  const forward=motor(l);
  assert.ok(forward.volts>3&&forward.volts<4.3);
  assert.ok(forward.ma>0&&beltSpeed(forward.rpm!)>30);
  l.parts.conveyor.loadPercent=45;
  assert.ok(motor(l).rpm!<forward.rpm!);
  delete l.parts.conveyor.loadPercent;
  [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
  assert.ok(beltSpeed(motor(l).rpm!)<0);
  l.wires.pop();
  assert.equal(motor(l).rpm,0);
});

test('An Uno controlling the L9110S can drive, reverse and brake the belt',()=>{
  const l=emptyBench();
  l.parts.conveyor={x:0,z:-55};
  l.parts.uno={x:-80,z:75};
  l.parts.driver={x:45,z:85};
  l.wires=[['5V','DRV VCC'],['GND','DRV GND'],['D5','DRV A-IA'],['D6','DRV A-IB'],
    ['DRV A1','BELT +'],['DRV A2','BELT −']].map(([a,b])=>({a,b,color:'#24272c'}));
  const bench=parseBench(l),a=1<<5,b=1<<6;
  assert.ok(motor(bench,a,a|b).rpm!>0);
  assert.ok(motor(bench,b,a|b).rpm!<0);
  assert.equal(motor(bench,0,a|b).rpm,0);
});

test('an aligned stack on a belt can be placed, saved and reopened',()=>{
  const l=emptyBench(),center=l.parts.conveyor={x:0,z:0,turn:0};
  const first=stackPart(l,'parcel','conveyor',center)!;
  const top=stackPart(first,'parcel2','parcel',center)!;
  assert.ok(top);
  const restored=parseBench(JSON.parse(JSON.stringify(top)));
  assert.equal(restored.parts.parcel2.support,'parcel');
  assert.equal(restored.parts.parcel2.rise,belt.height+54);
});

test('A drop near the edge of a rotated belt seats only cartons and saves the deck height',()=>{
  const l=emptyBench(),base=l.parts.conveyor2={x:310,z:-185,turn:1};
  assert.deepEqual(getSockets(l).filter(s=>s.part==='conveyor2').map(s=>s.id),['BELT2 +','BELT2 −']);
  const pos=worldPoint(base,{x:135,z:33});
  const loaded=stackPart(l,'parcel','conveyor2',pos,1)!;
  const p=parseBench(loaded).parts.parcel;
  assert.equal(p.rise,belt.height);
  assert.deepEqual(localPoint(base,p),{x:115,z:22});
  assert.equal(stackPart(loaded,'parcel2','conveyor2',p),undefined);
  assert.equal(stackPart(loaded,'parcel2','parcel',p),undefined);
  assert.equal(stackPart(l,'battery','conveyor2',base),undefined);
  loaded.parts.parcel.z+=50;
  assert.throws(()=>parseBench(loaded));
});

test('Boxes queue at the end stop, reverse without overlap and ignore held or unseated cargo',()=>{
  const drive={x:0,z:0,turn:0,top:belt.height,speed:50};
  const loads=[-106,-56,-7,0,0,0].map((x,i)=>({x,z:i===5?44:0,y:i===4?62:60,yaw:0}));
  assert.equal(convey(loads,drive,0,3),false);
  assert.ok(convey(loads,drive,1,3));
  assert.deepEqual(loads.map(b=>b.x),[-56,-6,43,0,0,0]);
  convey(loads,drive,10,3);
  assert.deepEqual(loads.map(b=>b.x),[51,83,115,0,0,0]);
  assert.equal(convey(loads,drive,.2,3),false);
  convey(loads,{...drive,speed:-50},10,3);
  assert.deepEqual(loads.map(b=>b.x),[-115,-83,-51,0,0,0]);
});

test('Rotated belts move along their own axis and leave other lanes independent',()=>{
  for(const turn of [0,1,2,3]){
    const drive={x:110,z:210,turn,top:belt.height,speed:25};
    const boxes=[{x:0,z:11},{x:100,z:-11}].map(q=>({...worldPoint(drive,q),y:60,yaw:-turn*Math.PI/2}));
    convey(boxes,drive,5);
    for(const b of boxes)assert.equal(localPoint(drive,b).x,115);
  }
});

test('End stops survive rotation and reload and reject invalid options',()=>{
  const l=example();
  assert.equal(l.parts.conveyor.motorStop,false);
  const fixture=emptyBench();
  fixture.parts.conveyor={x:0,z:0,motorStop:false,idlerStop:true};
  const rotated=rotatePart(fixture,'conveyor')!;
  const p=parseBench(JSON.parse(JSON.stringify(rotated))).parts.conveyor;
  assert.equal(p.motorStop,false);
  assert.equal(p.idlerStop,true);
  assert.throws(()=>parseBench({...l,parts:{...l.parts,conveyor:{...p,motorStop:1}}}));
  l.parts.battery.motorStop=false;
  assert.throws(()=>parseBench(l));
});

function centerY(load:BeltLoad){
  const q=load.rotation!;
  return load.y+27*(1-2*(q.x*q.x+q.z*q.z));
}
test('Both exits tip cartons off the roller, even when paused and then unpowered mid-fall',async t=>{
  const drops=await createDrops();
  t.after(()=>drops.dispose());
  for(const turn of [0,1,2,3])for(const sign of [1,-1]){
    const drive={x:120,z:-104,top:60,turn,speed:sign*45,motorStop:sign<0,idlerStop:sign>0};
    drops.configure([drive],[]);
    const load:BeltLoad={...worldPoint(drive,{x:115*sign,z:0}),y:60,yaw:-turn*Math.PI/2};
    const boxes=[load];
    convey(boxes,drive,.5,-1,drops);
    assert.ok(load.rotation);
    drops.step(boxes,.1);
    assert.ok(centerY(load)<87&&centerY(load)>60);
    const before=JSON.stringify(load);
    assert.equal(drops.step(boxes,0),false);
    assert.equal(JSON.stringify(load),before);
    drive.speed=0;
    for(let n=0;n<150;n++)drops.step(boxes,1/60);
    assert.ok(centerY(load)>10&&centerY(load)<28);
    assert.ok(localPoint(drive,load).x*sign>belt.axis);
    drops.reset();
    assert.equal(load.rotation,undefined);
  }
});

test('Cartons obey the installed bar, then collide after it is removed instead of passing through the mat',async t=>{
  const drops=await createDrops();
  t.after(()=>drops.dispose());
  const drive={x:0,z:0,top:60,turn:0,speed:43,motorStop:true};
  drops.configure([drive],[]);
  const boxes:BeltLoad[]=[-106,-56,-7].map(x=>({x,y:60,z:0,yaw:0}));
  convey(boxes,drive,10,-1,drops);
  assert.deepEqual(boxes.map(b=>b.x),[51,83,115]);
  drive.motorStop=false;
  for(let n=0;n<300;n++){
    convey(boxes,drive,1/60,-1,drops);
    drops.step(boxes,1/60);
  }
  for(const b of boxes){
    assert.ok(b.rotation);
    assert.ok(centerY(b)>10&&centerY(b)<85);
    assert.ok(b.x>belt.axis);
  }
  assert.ok(boxes.some(b=>Math.abs(b.rotation!.z)>.45));
  assert.ok(Math.abs(boxes[2].x-boxes[1].x)>20||Math.abs(centerY(boxes[2])-centerY(boxes[1]))>20);
});

