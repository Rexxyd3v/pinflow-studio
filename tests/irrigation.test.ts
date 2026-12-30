import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBench,removePart,place,getSockets,emptyBench} from '../src/circuit/bench.ts';
import {transformSelection} from '../src/circuit/selection.ts';
import {advanceWater,connectHose,hoseEndpoints,irrigationExample,pumpState,reserveMl,seatPump,waterDrop} from '../src/circuit/irrigation.ts';
import {tankWater,pourWater,wetness} from '../src/circuit/water.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('5 V irrigation demo supplies the pump from the buck and conserves the water transferred',()=>{
  let l=parseBench(JSON.parse(JSON.stringify(irrigationExample())));
  const result=solveDC(l),r=result.devices.find(r=>r.key==='waterPump')!;
  assert.equal(r.volts,5);assert.equal(r.ma,200);assert.ok(r.enabled);
  assert.equal(pumpState(l,r.key,r).flow,120);
  const carry=new Map();
  for(let i=0;i<10;i++)l=advanceWater(l,result.devices,.1,carry);
  assert.equal(wetness(l,'basil'),48);
  assert.equal(tankWater(l.parts.waterTank),302);
  let spill=0;
  const collect=(id:string,ml:number)=>{assert.equal(id,'basil');spill+=ml;};
  l=advanceWater(l,result.devices,4,carry,collect);
  assert.equal(wetness(l,'basil'),100);
  assert.ok(spill>0);
  assert.equal(l.parts.basil.saucerMl,13);
  assert.equal(tankWater(l.parts.waterTank)+spill+85+13,335);
  assert.equal(pumpState(l,r.key,r).status,'Overflowing');
  l=advanceWater(l,result.devices,15,carry,collect);
  assert.equal(tankWater(l.parts.waterTank),reserveMl);
  assert.equal(spill+85+13+reserveMl,335);
  assert.equal(advanceWater(l,result.devices,.1,carry),l);
  assert.equal(carry.size,0);
});

test('No delivery if power is missing, reversed, out of range or insufficient',()=>{
  for(const state of ['missing','reversed','high','low']){
    const l=irrigationExample();
    if(state==='missing')l.wires.pop();
    if(state==='reversed')[l.wires[2].b,l.wires[3].b]=[l.wires[3].b,l.wires[2].b];
    if(state==='high'){
      l.parts.batteryPair.hidden=true;
      l.parts.batteryQuad={x:167,z:67,turn:1,cells:4};
      l.wires[0].a='QUAD +';l.wires[1].a='QUAD −';
      l.parts.buck.setpoint=13;
    }
    if(state==='low')l.parts.buck.setpoint=3;
    const r=solveDC(l).devices.find(d=>d.key==='waterPump')!;
    assert.ok(!r.enabled,state);assert.equal(advanceWater(l,[r],1,new Map()),l);
  }
});

test('5–12 V pump scales flow with supply, and counts drainage before runoff',()=>{
  const l=irrigationExample();
  l.parts.basil.soilMoisture=98;
  const readings=solveDC(l).devices;
  const pump=readings.find(d=>d.kind==='waterPump')!;
  const spill:number[]=[];
  const step=(layout:typeof l,ml:number)=>advanceWater(layout,readings,ml*3.6/120,new Map(),(_,n)=>spill.push(n));
  let wet=step(l,10);
  assert.equal(wet.parts.basil.saucerMl,8);
  assert.equal(pumpState(wet,pump.key,pump).status,'Filling saucer');
  assert.deepEqual(spill,[]);
  wet=step(wet,10);
  assert.equal(wet.parts.basil.saucerMl,13);
  assert.deepEqual(spill,[5]);
  wet=step(wet,10);
  assert.deepEqual(spill,[5,10]);
  assert.equal(tankWater(wet.parts.waterTank),305);
  l.parts.batteryPair.hidden=true;
  l.parts.batteryQuad={x:167,z:67,turn:1,cells:4};
  l.wires[0].a='QUAD +';l.wires[1].a='QUAD −';
  for(const v of [5,9,12,12.5]){
    l.parts.buck.setpoint=v;
    const reading=solveDC(l).devices.find(r=>r.kind==='waterPump')!;
    assert.equal(reading.volts,v);
    assert.equal(reading.enabled,v<=12);
    const flow=pumpState(l,pump.key,reading).flow;
    if(v===12)assert.equal(flow,240);
    if(v>12)assert.equal(flow,0);
    if(v===9)assert.ok(flow>120&&flow<240);
  }
});

test('An exposed intake stops pumping. The bottle replenishes the tank up to 400 mL',()=>{
  const l=irrigationExample();l.parts.waterTank.waterMl=reserveMl+4;
  const r=solveDC(l).devices;
  const wet=advanceWater(l,r,1,new Map());
  assert.equal(tankWater(wet.parts.waterTank),reserveMl);
  assert.equal(wetness(wet,'basil'),19);
  assert.equal(advanceWater(wet,r,1,new Map()),wet);
  wet.parts.waterBottle={x:-210,z:0};
  const full=pourWater(wet,'waterBottle','waterTank',20)!;
  assert.equal(tankWater(full.next.parts.waterTank),reserveMl+20);
  assert.equal(advanceWater(full.next,r,1,new Map()).parts.basil.soilMoisture,39);
  wet.parts.waterTank.waterMl=399;
  assert.equal(pourWater(wet,'waterBottle','waterTank',25)?.spill,24);
});

test('Free outlet spills onto the mat, while a bare nozzle or a return hose recirculates',()=>{
  const l=irrigationExample(),r=solveDC(l).devices.find(d=>d.key==='waterPump')!;
  const free=connectHose(l,'waterHose','waterPump')!;
  const events:[string,number][]=[];
  const next=advanceWater(free,[r],1,new Map(),(id,ml)=>events.push([id,ml]));
  assert.deepEqual(events,[['waterHose',33]]);
  assert.equal(wetness(next,'basil'),15);
  assert.equal(tankWater(next.parts.waterTank),302);
  for(const loop of [removePart(l,'waterHose'),connectHose(l,'waterHose','waterPump','waterTank')!]){
    assert.equal(pumpState(loop,r.key,r).flow,120);
    assert.equal(advanceWater(loop,[r],1,new Map()),loop);
  }
  l.parts.waterTank2={x:240,z:0,waterMl:397};
  const tanks=connectHose(l,'waterHose','waterPump','waterTank2')!;
  const out=advanceWater(tanks,[r],1,new Map(),(id,ml)=>events.push([id,ml]));
  assert.equal(tankWater(out.parts.waterTank2),400);
  assert.equal(tankWater(out.parts.waterTank),302);
  assert.deepEqual(events[1],['waterTank2',30]);
});

test('A loose hose can connect by dropping on soil, follows moved parts and detaches on deletion',()=>{
  let l=emptyBench();
  l.parts.waterTank={x:80,z:0};l.parts.basil={x:-80,z:0};
  l=seatPump(l,'waterPump','waterTank')!;
  assert.ok(l);assert.ok(!seatPump(l,'waterPump2','waterTank'));
  l=waterDrop(l,'waterHose','basil')!;
  assert.equal(l.parts.waterHose.pumpId,'waterPump');
  assert.ok(!connectHose(l,'waterHose2','waterPump','basil'));
  const before=hoseEndpoints(l,l.parts.waterHose);
  assert.ok(before.start&&before.end);
  const moved=transformSelection(l,['waterTank'],45,3)!;
  assert.ok(parseBench(moved));
  assert.equal(hoseEndpoints(moved,moved.parts.waterHose).start!.x,before.start.x+45);
  assert.equal(moved.parts.waterPump.x,moved.parts.waterTank.x);
  const shifted=place(l,'basil',{x:-180,z:0})!;
  assert.equal(hoseEndpoints(shifted,shifted.parts.waterHose).end!.x,before.end.x-100);
  const removed=removePart(l,'waterPump');
  assert.equal(removed.parts.waterHose.pumpId,undefined);
  assert.equal(removePart(removed,'basil').parts.waterHose.outletId,undefined);
  assert.equal(removePart(l,'waterTank').parts.waterPump.support,undefined);
  assert.ok(!getSockets(l).some(s=>s.part==='waterTank'||s.part==='waterHose'));
});

test('Project reader rejects invalid links, duplicate pumps and impossible volumes',()=>{
  const l=irrigationExample();
  for(const change of [{pumpId:'basil'},{outletId:'buck'},{outletId:'basil2'}]){
    const x=structuredClone(l);Object.assign(x.parts.waterHose,change);
    assert.throws(()=>parseBench(x));
  }
  const two=structuredClone(l);
  two.parts.waterPump2={...two.parts.waterPump};
  assert.throws(()=>parseBench(two));
  l.parts.waterTank.waterMl=401;assert.throws(()=>parseBench(l));
});

test('Hose can supply the FC-37, FC-28 and a second tank without wetting the plant',()=>{
  for(const target of ['rainPlate','soilProbe','waterTank2']){
    const l=irrigationExample();
    l.parts[target]={x:-255,z:0};
    const connected=connectHose(l,'waterHose','waterPump',target)!;
    const initial=wetness(connected,target);
    const output=advanceWater(connected,solveDC(connected).devices,1,new Map());
    assert.ok(wetness(output,target)>initial);
    assert.equal(wetness(output,'basil'),15);
    assert.ok(parseBench(output));
  }
});
