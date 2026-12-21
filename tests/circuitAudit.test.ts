import test from 'node:test';
import {wireClearance} from '../src/circuit/scene/wireClearance.ts';
import {Vector3} from 'three';
import assert from 'node:assert/strict';
import {emptyBench,place,parseBench,colors,getSockets,rotatePart,snapMount,available,byId,initial,stackPart,contactBoxes,contactsOverlap,type Layout} from '../src/circuit/bench.ts';
import {duplicateSelection,transformSelection,selectionSet,removeSelection,detachCarrier} from '../src/circuit/selection.ts';
import {carExample} from '../src/robotics/car.ts';
import {plugConflict,wireEnd} from '../src/circuit/flatWires.ts';
import {jumperOhms,routedOhms} from '../src/electronics/physicalEffects.ts';
import {solveDC,connectedNet} from '../src/electronics/dc.ts';
import {createProject,serializeProject} from '../src/app/projects.ts';

function setup(){
  const l=emptyBench();
  l.parts.uno={x:-90,z:0};
  l.parts.perfGreenM={x:0,z:0};
  getSockets(l);
  return l;
}
const at={x:2.54,z:-11.43};
function roundTrip(l:Layout){
  const json=serializeProject({...createProject('QA','uno'),view:'circuit',circuit:l});
  return parseBench(JSON.parse(json).circuit);
}

test('Moving wheels without their motors frees both axle slots and survives reopening',()=>{
  const {circuit:l}=carExample('carTwo');
  const before=JSON.stringify(l);
  const moved=roundTrip(transformSelection(l,['wheel','wheel2'],250,0)!);
  for(const id of ['ttMotor','ttMotor2']){
    assert.equal(moved.parts[id].wheel,undefined);
    assert.equal(moved.parts[id].rearWheel,undefined);
  }
  for(const id of ['wheel','wheel2'])assert.equal(moved.parts[id].deck,undefined);
  assert.equal(JSON.stringify(l),before);
  const together=roundTrip(transformSelection(l,['chassisTwo'],20,0)!);
  assert.equal(together.parts.ttMotor.rearWheel,'wheel');
  assert.equal(together.parts.wheel.deck,'chassisTwo');
});

test('Removing only a chassis preserves wiring, whereas deleting the assembly clears it',()=>{
  for(const example of ['carTwo','carFour'] as const){
    const {circuit:l}=carExample(example);
    const chassis=example==='carTwo'?'chassisTwo':'chassisFour';
    const ids=selectionSet(l,[chassis]);
    const separated=roundTrip(detachCarrier(l,chassis)!);
    assert.ok(!separated.parts[chassis].hidden);
    assert.equal(separated.parts.ttMotor.deck,undefined);
    assert.deepEqual(separated.wires,l.wires);
    const next=roundTrip(removeSelection(l,ids));
    for(const key of ids)if(key!==chassis){
      assert.ok(next.parts[key]&&!next.parts[key].hidden);
      assert.equal(next.parts[key].deck,undefined);
    }
    assert.deepEqual(next.wires,l.wires);
    const cleared=roundTrip(removeSelection(l,ids,true));
    assert.ok(Object.values(cleared.parts).every(p=>p.hidden));
    assert.equal(cleared.wires.length,0);
  }
});

test('Removing a card reader preserves the same microSD and media identity',()=>{
  const l=emptyBench();
  l.parts.sdModule={x:0,z:0};
  const card=place(l,'microSd',{x:0,z:0})!;
  const ejected=roundTrip(detachCarrier(card,'sdModule')!);
  assert.equal(ejected.parts.microSd.reader,undefined);
  assert.equal(ejected.parts.microSd.cardId,card.parts.microSd.cardId);
  assert.ok(!ejected.parts.sdModule.hidden);
  const result=roundTrip(removeSelection(card,selectionSet(card,['sdModule'])));
  assert.equal(result.parts.microSd.cardId,card.parts.microSd.cardId);
  assert.equal(result.parts.microSd.reader,undefined);
  assert.ok(!result.parts.microSd.hidden);
});
test('Numbered LEDs cannot bypass occupied holes by stacking on the board',()=>{
  const l=emptyBench();
  l.parts.uno={x:100,z:0};
  l.parts.breadboard={x:0,z:0};
  l.parts.led={x:60,z:40};
  getSockets(l);
  l.wires=[{a:'BB E8',b:'SCL',color:colors.Blue}];
  const center={x:0,z:0};
  assert.equal(snapMount(l,'led2',center),undefined);
  assert.equal(stackPart(l,'led2','breadboard',center),undefined);
  assert.equal(stackPart(setup(),'led2','perfGreenM',center),undefined);
  const next=snapMount(l,'led2',{x:10,z:10})!;
  assert.equal(roundTrip(next).parts.led2.holes?.length,2);
});

test('Duplicating or dragging a loose wheel respects the full tyre footprint',()=>{
  const l=emptyBench();
  l.parts.wheel={x:0,z:0};
  const copy=duplicateSelection(l,['wheel'])!.layout;
  const {wheel,wheel2}=roundTrip(copy).parts;
  assert.ok(!contactsOverlap(contactBoxes('wheel',wheel),contactBoxes('wheel2',wheel2)));
  assert.equal(transformSelection(copy,['wheel2'],-wheel2.x,-wheel2.z),undefined);
});

test('A group leaves its chassis together, with its mounted parts and wires intact',()=>{
  const l=emptyBench();
  l.parts.chassisTwo={x:0,z:0};
  l.parts.breadboard={x:-38,z:0,deck:'chassisTwo',group:'group1'};
  l.parts.driver={x:40,z:0,deck:'chassisTwo',group:'group1'};
  getSockets(l);
  const seated=snapMount(l,'led',{x:-38,z:10})!;
  const ids=['breadboard','driver','led'];
  const near=transformSelection(seated,['driver'],0,5)!;
  for(const id of ids)assert.equal(near.parts[id].deck,'chassisTwo');
  assert.equal(transformSelection(seated,['driver'],0,65),undefined);
  const moved=roundTrip(transformSelection(seated,['driver'],0,180)!);
  for(const id of ids)assert.equal(moved.parts[id].deck,undefined);
  assert.deepEqual(moved.parts.led.holes,seated.parts.led.holes);
  const car=transformSelection(moved,['chassisTwo'],15,0)!;
  for(const id of ids)assert.deepEqual(car.parts[id],moved.parts[id]);
});
test('Both jumper types reserve perfboard holes before and after component placement',()=>{
  for(const solid of [true,false]){
    const l=setup();
    l.wires=[{a:'5V',b:'PGM E13',color:colors.Red,solid}];
    assert.equal(place(l,'led',at),undefined);
    const next=roundTrip(snapMount(l,'led',at)!);
    assert.ok(!next.parts.led.holes!.includes('PGM E13'));
    assert.deepEqual(next.wires,l.wires);
    const reverse=place(setup(),'led',at)!;
    assert.ok(!available(reverse,byId.get('PGM E13')!));
    reverse.wires=l.wires;
    assert.throws(()=>roundTrip(reverse));
  }
});
test('A deleted base ID is reused only once when duplicating two wired LEDs',()=>{
  const l=emptyBench();
  l.parts.led2={x:-40,z:0,ledColor:'green'};
  l.parts.led3={x:40,z:0,ledColor:'blue'};
  l.wires=[{a:'LED2 +',b:'LED3 −',color:colors.Blue}];
  const copy=duplicateSelection(l,['led2','led3'])!;
  const restored=roundTrip(copy.layout);
  assert.equal(new Set(copy.keys).size,2);
  assert.deepEqual(copy.keys.map(k=>restored.parts[k].ledColor),['green','blue']);
  assert.equal(byId.get(restored.wires[1].a)?.part,copy.keys[0]);
  assert.equal(byId.get(restored.wires[1].b)?.part,copy.keys[1]);
  assert.equal(l.parts.led.hidden,true);
});
test('Crossing jumpers with vertical clearance do not count as collisions',()=>{
  const tube=(...coords:number[][])=>({radius:.7,points:coords.map(([x,y,z])=>new Vector3(x,y,z))});
  const lead=tube([-8,0,0],[8,0,0]);
  const over=tube([0,2,-6],[0,2,0],[0,2,6]);
  const through=tube([0,1,-5],[0,1,5]);
  const parallel=tube([-1,0,.5],[9,0,.5]);
  const short=tube([0,0,-8],[0,0,-2]);
  assert.deepEqual(wireClearance(lead,[over,through,parallel,short]),{crossings:1,overlaps:2});
});
test('Hover traces connected strips and jumpers without crossing a resistor',()=>{
  for(const losses of [true,false]){
    const {links}=solveDC({...initial,physics:{losses}});
    assert.deepEqual(connectedNet(links,'BB C4'),new Set(['D13','BBupper4']));
    assert.deepEqual(connectedNet(links,'BB D9'),new Set(['BBupper9','BBupper11']));
  }
});
test('Wired parts cannot lose their leads by mounting on either type of board',()=>{
  for(const key of ['perfGreenM','breadboard']){
    const l=emptyBench();
    l.parts[key]={x:0,z:0};l.parts.led={x:70,z:0};l.parts.uno={x:-95,z:0};
    l.wires=[{a:'5V',b:'LED +',color:colors.Red},{a:'GND',b:'LED −',color:colors.Blue}];
    assert.equal(snapMount(l,'led',at),undefined);
    assert.equal(place(l,'led',at),undefined);
    assert.equal(roundTrip(l).wires.length,2);
    assert.ok(snapMount({...l,wires:[]},'led',at)?.parts.led.holes);
  }
});
test('Project validation checks ownership, lead pattern, position and rotation',()=>{
  const l=place(setup(),'led',at)!;
  const rotated=rotatePart(l,'perfGreenM')!;
  roundTrip(rotated);
  for(const invalid of [
    {...l.parts,led2:{...l.parts.led}},
    {...l.parts,led:{...l.parts.led,x:21}},
    {...l.parts,led:{...l.parts.led,turn:2}},
    {...l.parts,perfGreenM:{...l.parts.perfGreenM,hidden:true}},
  ])assert.throws(()=>roundTrip({...l,parts:invalid}));
});
test('Tight plug clearance rejects moves into a PCB and allows older projects to move out',()=>{
  function gap(mm:number){
    const l=setup();
    l.parts.lcd={x:35+mm+41.9,z:0};
    l.wires=[{a:'LCD GND',b:'PGM E6',color:colors.Red}];
    return l;
  }
  const close=gap(6),far=gap(21);
  assert.equal(wireEnd(close,close.wires[0],'LCD GND')?.length,13.4);
  assert.ok(plugConflict(close,far));
  assert.ok(plugConflict(close,{...close,wires:[]}));
  assert.equal(plugConflict(gap(10),close),undefined);
  assert.equal(plugConflict(far,close),undefined);
  assert.equal(roundTrip(close).wires.length,1);
});
test('Losses track wire type, height and bends and update on obstacle changes',()=>{
  const l=setup();
  const w={a:'PGM C3',b:'PGM C17',color:colors.Blue,solid:true,flat:true};
  l.wires=[w];
  const base=routedOhms(l);
  assert.equal(routedOhms(l),base);
  assert.ok(jumperOhms(l,{...w,solid:false})>base[0]);
  assert.ok(jumperOhms(l,{...w,flat:false})>base[0]);
  assert.ok(jumperOhms(l,{...w,bends:[{x:4,z:10}]})>base[0]);
  l.parts.led={x:-8,z:-16.51};
  assert.notEqual(routedOhms(l)[0],base[0]);
  const powered=structuredClone(initial);
  powered.physics={losses:true};
  const dc=solveDC(powered,1<<13);
  assert.ok(dc.wireLoss.length>0);
  for(const item of dc.wireLoss)assert.equal(item.ohms,routedOhms(powered)[item.index]);
});
