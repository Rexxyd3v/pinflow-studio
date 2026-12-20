import assert from 'node:assert/strict';
import test from 'node:test';
import {boundsOf,getSockets,place,rgbWireGuide,rotatePart,socketPoint,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {echoDuration} from '../src/electronics/digital.ts';

const wire=(a:string,b:string)=>({a,b,color:'#273745'});

test('loose RGB sockets clear the lens and neighbouring plugs in all orientations',()=>{
  const layout:Layout={parts:{rgb2:{x:32,z:-15}},wires:[]};
  const sockets=getSockets(layout);
  assert.deepEqual(sockets.map(s=>s.id),['RGB2 R','RGB2 GND','RGB2 G','RGB2 B']);
  for(let turn=0;turn<4;turn++) {
    const base={...layout.parts.rgb2,turn};
    const [w,d]=boundsOf('rgb2',turn);
    const contacts=sockets.map(s=>socketPoint(base,s));
    for(const [i,p] of contacts.entries()) {
      const x=Math.abs(p.x-base.x),z=Math.abs(p.z-base.z);
      assert.ok(x+1.35<w && z+1.35<d);
      assert.ok(Math.hypot(x,z)>2.86+1.35+1);
      for(const q of contacts.slice(i+1)) assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>2.7);
    }
  }
});

test('only inward jumper paths detour around a loose RGB lens',()=>{
  const layout:Layout={parts:{rgb:{x:0,z:0}},wires:[]};
  getSockets(layout);
  assert.equal(rgbWireGuide(layout,'RGB G',{x:45,z:0}),undefined);
  const guide=rgbWireGuide(layout,'RGB G',{x:-45,z:-2.25})!;
  assert.ok(guide.z< -5);
  layout.parts.rgb.turn=1;
  const rotated=rgbWireGuide(layout,'RGB G',{x:2.25,z:-45})!;
  assert.ok(rotated.x>5);
  assert.equal(rgbWireGuide(layout,'RGB G',{x:2.25,z:45}),undefined);
});

test('four-lead packages snap with distinct holes and can rotate',()=>{
  const layout:Layout={parts:{halfboard:{x:0,z:0}},wires:[]};
  getSockets(layout);
  const button=place(layout,'button',{x:-6.35,z:0})!;
  const legs=button.parts.button.holes!;
  assert.equal(legs.length,4);
  assert.equal(new Set(legs).size,4);
  const rgb=place(button,'rgb',{x:11.43,z:10.16})!;
  assert.equal(rgb.parts.rgb.holes?.length,4);
  const strips=rgb.parts.rgb.holes!.map(id=>Number(id.match(/\d+$/)![0]));
  assert.deepEqual(strips,strips.map((_,i)=>strips[0]+i));
  assert.equal(rotatePart(rgb,'rgb')?.parts.rgb.holes?.length,4);
});

test('pushbutton preserves its paired terminals and only joins sides when held',()=>{
  const layout:Layout={parts:{uno:{x:0,z:0},button:{x:80,z:0}},wires:[
    wire('SW A1','GND 1'),wire('SW A2','D3'),wire('SW B2','D2'),
  ]};
  const idle=solveDC(layout);
  assert.deepEqual(idle.digital.nets,[{pins:[3],level:false}]);
  const pressed=solveDC(layout,0,0,new Set(),{},new Set(['button']));
  assert.deepEqual(pressed.digital.nets,[{pins:[2,3],level:false}]);
  const loaded=solveDC(layout,1<<2,1<<2,new Set(),{},new Set(['button']));
  assert.match(loaded.uno[0].issue,/overload/);
  assert.ok(loaded.uno[0].contacts.find(c=>c.pin===2)!.ma>190);
});

test('sonar route needs a 5V supply, common ground and two isolated signals',()=>{
  const layout:Layout={parts:{uno:{x:0,z:0},sonar:{x:80,z:0}},wires:[
    wire('5V','SONAR VCC'),wire('GND','SONAR GND'),
    wire('D7','SONAR TRIG'),wire('D8','SONAR ECHO'),
  ]};
  assert.deepEqual(solveDC(layout).digital.sonar,[{key:'sonar',trig:7,echo:8,distance:50}]);
  assert.equal(echoDuration(50),46400);
  assert.equal(echoDuration(401),0);
  assert.equal(echoDuration(null),0);
  layout.wires[0]=wire('3V3','SONAR VCC');
  assert.equal(solveDC(layout).digital.sonar.length,0);
});

test('RGB current and burnout are independent for each diode',()=>{
  const layout:Layout={parts:{uno:{x:0,z:0},rgb:{x:80,z:0},resistor:{x:60,z:0}},wires:[
    wire('GND','RGB GND'),wire('5V','RGB R'),wire('5V','R1 A'),wire('R1 B','RGB B'),
  ]};
  const reading=solveDC(layout).readings;
  assert.deepEqual(reading.map(r=>[r.channel,r.state]),[['R','Burned out'],['G','Off'],['B','On']]);
  assert.ok(reading[2].ma>8 && reading[2].ma<11);
  assert.equal(solveDC(layout,0,0,new Set(['rgb:R'])).readings[2].ma,reading[2].ma);
});

test('upright HC-SR04 uses four strips in VCC TRIG ECHO GND order',()=>{
  const base:Layout={parts:{halfboard:{x:0,z:0},uno:{x:100,z:0}},wires:[]};
  getSockets(base);
  const mounted=place(base,'sonar',{x:0,z:-10.16})!;
  assert.deepEqual(mounted.parts.sonar.holes,['BBH C14','BBH C15','BBH C16','BBH C17']);
  mounted.wires=['5V','D7','D8','GND'].map((id,i)=>wire(id,'BBH A'+(14+i)));
  assert.deepEqual(solveDC(mounted).digital.sonar,[{key:'sonar',trig:7,echo:8,distance:50}]);
  assert.equal(solveDC(mounted,0,1<<8).digital.sonar.length,0);
  assert.match(solveDC(mounted,0,1<<8).sonars[0].issue,/INPUT/);
  const rotated=rotatePart(mounted,'halfboard')!;
  assert.deepEqual(solveDC(rotated).digital.sonar,solveDC(mounted).digital.sonar);
  mounted.wires.pop();
  assert.equal(solveDC(mounted).digital.sonar.length,0);
});
