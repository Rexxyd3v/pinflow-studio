import test from 'node:test';
import assert from 'node:assert/strict';
import {powerExample,colors,lcdExample} from '../src/circuit/bench.ts';
import {debugCircuit,faultPath} from '../src/circuit/debugCircuit.ts';
import {calculator} from '../src/storage/sheet.ts';
import {buildAdvice} from '../src/editor/buildAdvice.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {convey} from '../src/robotics/conveyor.ts';
import {advanceMechanics,motionBudget} from '../src/circuit/scene/motionQuality.ts';
import {advanceWater,irrigationExample,pumpState} from '../src/circuit/irrigation.ts';

test('diagnostics locate open breadboard rows, reversed series LED and short path',()=>{
  for(const [part,index] of [['led',4],['resistor',2]] as const){
    const l=powerExample();
    l.wires.splice(index,1);
    assert.ok(debugCircuit(l,solveDC(l)).some(f=>f.part===part&&f.reason==='Open lead'));
  }
  const reversed=powerExample();
  reversed.parts.led.holes!.reverse();
  assert.match(debugCircuit(reversed,solveDC(reversed))[0].reason,/reversed/);
  const short=powerExample();
  short.wires.push({a:'BBH T+9',b:'BBH T-9',color:colors.Black});
  const dc=solveDC(short),issues=debugCircuit(short,dc);
  assert.equal(issues.length,1);
  assert.deepEqual(faultPath(short,dc.links,issues[0].pins),new Set([0,1,5]));
});
test('LCD debugger identifies swapped I2C and reports both pins',()=>{
  const l=lcdExample();
  [l.wires[2].b,l.wires[3].b]=[l.wires[3].b,l.wires[2].b];
  const issue=debugCircuit(l,solveDC(l)).find(f=>f.part==='lcd')!;
  assert.match(issue.reason,/swapped/);
  assert.deepEqual(new Set(issue.pins),new Set(['LCD SDA','LCD SCL']));
});
test('slower belt reversal preserves forward inertia but respects the front obstacle',()=>{
  for(const blocked of [false,true]){
    const base={x:0,z:0,y:60,yaw:0},upper={...base,y:114};
    const loads=[base,upper];
    const drive={x:0,z:0,top:60,turn:0,speed:100};
    convey(loads,drive,.01);
    if(blocked)loads.push({...upper,x:33.2});
    convey(loads,{...drive,speed:-10},.01);
    assert.ok(upper.x>1&&base.x<1);
    if(blocked)assert.ok(upper.x<=1.201);
  }
});
test('sheet arithmetic and library build guidance handle missing data',()=>{
  const calc=calculator([['text','=1/A1','=AVERAGE(A2:A3)','=MIN(A2:A3)','=MAX(A2:A3)']]);
  assert.deepEqual([1,2,3,4].map(i=>calc(i,0)),['#VALUE!','#DIV/0!','0','0']);
  assert.equal(buildAdvice('fatal error: ArduinoJson.h: No such file or directory')?.header,'ArduinoJson.h');
  assert.equal(buildAdvice('Build succeeded'),undefined);
});

test('diagnostics follow breadboard strips, including a bridged resistor and rail short',()=>{
  const l=powerExample();
  assert.deepEqual(debugCircuit(l,solveDC(l)),[]);
  l.wires.push({a:'BBH C8',b:'BBH C13',color:colors.Red});
  assert.ok(debugCircuit(l,solveDC(l)).some(f=>f.part==='resistor'&&f.pins.length===2));
  l.wires.push({a:'BBH T+9',b:'BBH T-9',color:colors.Black});
  assert.ok(debugCircuit(l,solveDC(l)).some(f=>f.reason==='Supply short'));
});
test('debugger distinguishes an open lead, reverse polarity and missing series resistor',()=>{
  const l=powerExample();
  l.parts.led={x:100,z:0};
  l.wires=[{a:'5V',b:'LED −',color:colors.Red}];
  const reason=()=>debugCircuit(l,solveDC(l)).find(f=>f.part==='led')?.reason;
  assert.equal(reason(),'Open lead');
  l.wires.push({a:'GND 1',b:'LED +',color:colors.Black});
  assert.match(reason()!,/reversed/);
  l.wires[0].b='LED +';l.wires[1].b='LED −';
  assert.match(reason()!,/directly/);
});
test('conveyor stops at a partially off-belt obstacle, including a large frame',()=>{
  const box={x:0,y:60,z:17,yaw:0};
  convey([box,{...box,x:60,z:30}],{x:0,z:0,turn:0,speed:120,top:60},1);
  assert.equal(box.x,28);
});
test('invalid frame and water deltas do not poison subsequent updates',()=>{
  advanceMechanics(NaN,1,()=>assert.fail());
  const l=irrigationExample(),readings=solveDC(l).devices,carry=new Map();
  assert.equal(advanceWater(l,readings,NaN,carry),l);
  assert.equal(carry.size,0);
  const pump=readings.find(r=>r.key==='waterPump')!;
  const flow=()=>pumpState(l,pump.key,pump).flow;
  const near=flow();l.parts.basil.x+=1500;
  assert.ok(flow()>0&&flow()<near);
});
test('warm room affects DC temperatures and quality recovery avoids resize chatter',()=>{
  const l=powerExample();
  l.physics={...l.physics,room:{temperature:38}};
  assert.ok(solveDC(l).protectedBoards[0].temperature>=38);
  const budget=motionBudget(2,false);
  for(let i=0;i<24;i++)budget(true,45);
  for(let i=0;i<12;i++)assert.equal(budget(true,15),.93);
  for(let i=0;i<11;i++)budget(true,15);
  assert.equal(budget(true,15),1.25);
});
