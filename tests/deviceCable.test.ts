import test from 'node:test';
import assert from 'node:assert/strict';
import {armCircuit} from '../src/robotics/robotArm.ts';
import {cableRoute} from '../src/circuit/scene/deviceCable.ts';
import {editCable,emptyBench,getSockets,parseBench,place,socketPoint,jumperSeat,worldPoint} from '../src/circuit/bench.ts';
import {irrigationExample} from '../src/circuit/irrigation.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('Loose SG90 housing lies down, including on rotated instances. All three contacts follow the housing.',()=>{
  const l=emptyBench();
  l.parts.servo={x:31,z:53};
  const pins=getSockets(l).filter(s=>s.part==='servo');
  assert.equal(pins.length,3);
  const orig=pins.map(s=>jumperSeat(l.parts.servo,s));
  assert.ok(orig.every(p=>p.y===1.65&&p.direction.z===1&&!p.female));
  const end={x:39,z:50,turn:1};
  const moved=editCable(l,'servo',{cableEnd:end,cableBends:[{x:-42,z:23}]})!;
  const rotated=parseBench(place(moved,'servo',{x:80,z:30},1,true));
  const base=rotated.parts.servo;
  assert.deepEqual(base.cableEnd,end);
  assert.deepEqual(base.cableBends,[{x:-42,z:23}]);
  const path=cableRoute(rotated,'servo');
  assert.equal(path.indices.length,1);
  const mid=socketPoint(base,pins[1]);
  assert.deepEqual(mid,{...worldPoint(base,end),y:1.65});
  pins.forEach((s,i)=>{
    const seat=jumperSeat(base,s);
    assert.equal(seat.direction.z,-1);
    const tail=worldPoint(base,path.paths[i].at(-1)!);
    assert.ok(Math.abs(seat.x-tail.x)<.01);
    assert.ok(Math.abs(seat.z-tail.z+10.65)<.01);
    assert.ok(path.paths[i].every(p=>p.y>=.65));
  });
  assert.equal(l.parts.servo.cableEnd,undefined);
});

test('Mounted pump can reroute its own cable with both jumpers still connected',()=>{
  const l=irrigationExample(),p=l.parts.waterPump;
  const moved=editCable(l,'waterPump',{cableEnd:{x:-40,z:74},cableBends:[{x:0,z:41}]})!;
  const copy=parseBench(JSON.parse(JSON.stringify(moved)));
  assert.deepEqual(copy.wires,l.wires);
  assert.equal(copy.parts.waterPump.support,'waterTank');
  assert.equal(copy.parts.waterPump.x,p.x);
  const pins=getSockets(copy).filter(s=>s.part==='waterPump');
  const seats=pins.map(s=>jumperSeat(copy.parts.waterPump,s));
  assert.ok(seats.every(v=>Math.abs(v.y-2.3)<.001&&v.female));
  assert.equal(Math.round(seats[1].x-seats[0].x),10);
  const route=cableRoute(copy,'waterPump');
  assert.ok(route.paths[0][route.indices[0]].y>53);
  assert.equal(solveDC(copy).devices.find(r=>r.key==='waterPump')?.volts,5);
  assert.equal(editCable(l,'waterPump',{cableEnd:{x:36,z:25}}),undefined);
  assert.equal(editCable(l,'waterPump',{cableEnd:{x:800,z:5}}),undefined);
  assert.throws(()=>parseBench({...l,parts:{...l.parts,waterPump:{...p,cableEnd:{x:0,z:NaN}}}}));
  assert.throws(()=>parseBench({...l,parts:{...l.parts,waterPump:{...p,cableBends:Array(9).fill({x:0,z:4})}}}));
});

test('The four arm leads end at independently movable flat connectors',()=>{
  const l=armCircuit();
  const moved=editCable(l,'servo2',{cableEnd:{x:-14,z:17}})!;
  assert.ok(moved);
  for(const id of ['servo','servo2','servo3','servo4']){
    const path=cableRoute(moved,id);
    assert.equal(path.paths[0][0].y,7);
    assert.equal(path.paths[1].at(-1)!.y,1.65);
  }
  assert.equal(moved.parts.servo,l.parts.servo);
});
