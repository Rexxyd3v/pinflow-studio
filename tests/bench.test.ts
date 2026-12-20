import test from 'node:test';
import assert from 'node:assert/strict';
import { available, initial, nudgePart, rotatePart, worldPoint, byId, removePart, snapMount, nextId, place, getSockets, type Layout, net, colors } from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';

function ledSource(layout:Layout,key='led') {
  const led=solveDC(layout,0x3fff).readings.find(l=>l.key===key);
  return led?.state==='On'?led.source:undefined;
}

test('adding another LED leaves the original and its wiring unchanged',()=>{
  const id=nextId(initial,'led');
  assert.equal(place(initial,id,initial.parts.led),undefined);
  const two=place(initial,id,{x:50.35,z:10.16})!;
  assert.deepEqual(two.parts.led,initial.parts.led);
  assert.deepEqual(two.wires,initial.wires);
  assert.deepEqual(two.parts[id].holes,['BB H11','BB H12']);
  assert.equal(ledSource(two),'D13');
  assert.equal(ledSource(two,id),undefined);
  const moved=place(two,id,{x:50,z:38})!;
  assert.equal(moved.parts[id].holes,undefined);
  assert.deepEqual(moved.parts.led,initial.parts.led);
  assert.notEqual(nextId(moved,'led'),id);
});

test('two LEDs on separate resistor paths use independent digital outputs',()=>{
  const two=place(initial,'led2',{x:50.35,z:10.16})!;
  const layout=place(two,'resistor2',{x:37.65,z:10.16})!;
  layout.wires.push(...[['D12','BB F4'],['BB F9','BB F11'],['BB F12','GND']].map(([a,b])=>({a,b,color:colors.Blue})));
  assert.equal(ledSource(layout),'D13');
  assert.equal(ledSource(layout,'led2'),'D12');
  layout.wires.pop();
  assert.equal(ledSource(layout,'led2'),undefined);
  assert.equal(ledSource(layout),'D13');
});

test('moving a second board carries only its own parts',()=>{
  const layout=place(initial,'breadboard2',{x:44,z:50})!;
  const pins=getSockets(layout).map(s=>s.id);
  assert.equal(new Set(pins).size,pins.length);
  assert.notEqual(net('BB2 A1'),net('BB A1'));
  assert.equal(net('BB2 A1'),net('BB2 C1'));
  const two=place(layout,'led2',{x:50.35,z:39.84})!;
  assert.deepEqual(two.parts.led2.holes,['BB2 C11','BB2 C12']);
  const moved=place(two,'breadboard2',{x:54,z:50})!;
  assert.ok(Math.abs(moved.parts.led2.x-two.parts.led2.x-10)<1e-9);
  assert.deepEqual(moved.parts.led,initial.parts.led);
});

test('deleting one component removes only its direct jumpers and leaves undo intact',()=>{
  const layout=place(initial,'led2',{x:50,z:38})!;
  getSockets(layout);
  layout.wires.push({a:'D12',b:'LED2 +',color:colors.Red});
  const result=removePart(layout,'led2');
  assert.deepEqual(result,initial);
  assert.equal(layout.wires.length,4);
  assert.ok(layout.parts.led2);
  assert.equal(nextId(result,'led'),'led2');
  const cleared=removePart(layout,'breadboard');
  assert.ok(cleared.parts.breadboard.hidden && cleared.parts.led.hidden && cleared.parts.resistor.hidden);
  assert.deepEqual(cleared.parts.led2,layout.parts.led2);
  assert.deepEqual(cleared.wires,[layout.wires[3]]);
});

test('snap a second LED to a nearby open pair without disturbing an occupied socket',()=>{
  const point={x:44+1.27,z:10.16};
  const wired={...initial,wires:[...initial.wires,{a:'D12',b:'BB H9',color:colors.Red}]};
  assert.equal(place(wired,'led2',point),undefined);
  const result=snapMount(wired,'led2',point)!;
  assert.ok(result.parts.led2.holes);
  assert.ok(!result.parts.led2.holes.includes('BB H9'));
  assert.ok(Math.hypot(result.parts.led2.x-point.x,result.parts.led2.z-point.z)<=3.7);
  assert.deepEqual(result.wires,wired.wires);
  assert.equal(snapMount(initial,'led2',initial.parts.led),undefined);
});

test('rotating a breadboard carries both leads and preserves electrical connections',()=>{
  const next=rotatePart(initial,'breadboard')!;
  assert.equal(next.parts.led.turn,1);
  const a=worldPoint(next.parts.breadboard,byId.get('BB C11')!);
  const b=worldPoint(next.parts.breadboard,byId.get('BB C12')!);
  assert.equal(a.x,b.x);
  assert.ok(Math.abs((a.z+b.z)/2-next.parts.led.z)<1e-8);
  assert.equal(ledSource(next),'D13');
  assert.deepEqual(next.wires,initial.wires);
  assert.equal(rotatePart(next,'breadboard',-1)?.parts.led.turn,0);
});

test('rotating loose parts respects collisions, and flipping leads preserves the hole pair',()=>{
  const next=rotatePart(initial,'led',2)!;
  assert.deepEqual(next.parts.led.holes,['BB C12','BB C11']);
  assert.equal(ledSource(next),undefined);
  const crowded=place(initial,'led2',{x:-30,z:40})!;
  assert.equal(rotatePart(crowded,'uno'),undefined);
  assert.equal(rotatePart(initial,'uno')!.parts.uno.turn,1);
  const loose=rotatePart(crowded,'led2')!;
  const vertical=snapMount(loose,'led2',{x:44,z:10})!;
  assert.equal(vertical.parts.led2.turn,1);
  assert.ok(vertical.parts.led2.holes!.every(id=>id.endsWith('9')));
});

test('arrow movement stays on the selected strip axis and respects plugs and edges',()=>{
  const right=nudgePart(initial,'led','ArrowRight')!;
  assert.deepEqual(right.parts.led.holes,['BB C12','BB C13']);
  assert.equal(nudgePart(right,'led','ArrowDown'),undefined);
  assert.deepEqual(right.wires,initial.wires);
  const lower=place(initial,'led2',{x:60.51,z:5.08})!;
  assert.deepEqual(nudgePart(lower,'led2','ArrowUp')!.parts.led2.holes,['BB E15','BB E16']);
  const edge=nudgePart(lower,'led2','ArrowRight')!;
  assert.equal(nudgePart(edge,'led2','ArrowRight'),undefined);
});

test('arrows follow the camera and board rotation and carry mounted parts',()=>{
  const rotated=rotatePart(initial,'breadboard')!;
  assert.deepEqual(nudgePart(rotated,'led','ArrowDown')!.parts.led.holes,['BB C12','BB C13']);
  assert.deepEqual(nudgePart(initial,'led','ArrowLeft',Math.PI)!.parts.led.holes,['BB C12','BB C13']);
  const moved=nudgePart(initial,'breadboard','ArrowDown')!;
  assert.ok(Math.abs(moved.parts.resistor.z-initial.parts.resistor.z-2.54)<1e-8);
  assert.equal(ledSource(moved),'D13');
});

test('keyboard placement can seat a loose LED at the edge without dropping jumpers',()=>{
  const loose=place(initial,'led2',{x:81,z:10.16})!;
  const mounted=nudgePart(loose,'led2','ArrowLeft')!;
  assert.deepEqual(mounted.parts.led2.holes,['BB H16','BB H17']);
  getSockets(loose);
  const wired={...loose,wires:[...loose.wires,{a:'D12',b:'LED2 +',color:colors.Blue}]};
  assert.equal(nudgePart(wired,'led2','ArrowLeft'),undefined);
});

test('breadboard placement accepts one empty row and keeps occupied pins protected',()=>{
  const board={...structuredClone(initial),wires:[]};
  const close=place(board,'led2',{x:board.parts.led.x,z:board.parts.led.z+5.08})!;
  assert.deepEqual(close.parts.led2.holes,['BB E11','BB E12']);
  assert.equal(place(board,'led2',{x:board.parts.led.x,z:board.parts.led.z+2.54}),undefined);
  assert.equal(available(close,byId.get('BB C11')!),false);
  assert.equal(available(close,byId.get('BB C14')!),true);
  const resistors=place(close,'resistor2',{x:board.parts.resistor.x,z:board.parts.resistor.z+2.54})!;
  assert.deepEqual(resistors.parts.resistor2.holes,['BB E4','BB E9']);
  assert.equal(place(close,'led2',{x:board.parts.led.x,z:board.parts.led.z}),undefined);
});
