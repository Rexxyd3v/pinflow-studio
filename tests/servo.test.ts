import test from 'node:test';
import assert from 'node:assert/strict';
import {ServoPulses,servoTarget,stepServo} from '../src/electronics/servo.ts';
import {getSockets,removePart,rotatePart,socketPoint,byId,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('servo pulse decoding distinguishes travel, detach and ordinary PWM',()=>{
  const pulses=new ServoPulses();
  function pulse(pin:number,time:number,width:number) {
    pulses.edge(pin,true,time);
    pulses.edge(pin,false,time+width);
  }
  for(const [index,width] of [544,1472,2400].entries()) {
    const t=index*20000;
    pulse(9,t,width);
    pulse(9,t+20000,width);
    const sample=pulses.sample(t+23000,1<<9)[9];
    assert.equal(sample,width);
    assert.equal(servoTarget(sample),index*90);
  }
  assert.deepEqual(pulses.sample(63000,0),{});
  assert.deepEqual(pulses.sample(130000,1<<9),{});
  pulse(9,61000,7000);
  assert.deepEqual(pulses.sample(68000,1<<9),{});
  for(let i=0;i<12;i++) pulse(3,i*2040,1100);
  assert.deepEqual(pulses.sample(25000,1<<3),{});
  assert.equal(stepServo(0,180,120),60);
  assert.equal(stepServo(90,80,120),80);
});

function circuit():Layout {
  return {parts:{uno:{x:-70,z:0},breadboard:{x:0,z:-60},servo:{x:0,z:0},servo2:{x:65,z:0}},
    wires:[['5V','SERVO VCC'],['GND 1','SERVO GND'],['D9','BB A3'],['BB C3','SERVO SIG'],
      ['GND 2','SERVO2 GND'],['D10','SERVO2 SIG']].map(([a,b])=>({a,b,color:'#dc1425'}))};
}
test('servo needs power and a distinct signal net even with simultaneous HIGH pins',()=>{
  const l=circuit();
  const [one,two]=solveDC(l,0x3fff).servos;
  assert.equal(one.pin,9);
  assert.equal(one.volts,5);
  assert.equal(two.pin,undefined);
  l.wires[0].a='3V3';
  assert.equal(solveDC(l).servos[0].issue,'Low supply');
  l.wires[0].a='5V';
  l.wires[1].b='SERVO SIG';
  assert.equal(solveDC(l).servos[0].pin,undefined);
});
test('rotating and removing independent servos preserves other connectors',()=>{
  const l=circuit();
  getSockets(l);
  const s=byId.get('SERVO2 SIG')!;
  assert.equal(s.part,'servo2');
  const rotated=rotatePart(l,'servo2')!;
  assert.equal(socketPoint(rotated.parts.servo2,s).x,49);
  const next=removePart(rotated,'servo2');
  assert.equal(next.wires.length,4);
  assert.equal(solveDC(next).servos[0].pin,9);
});
test('servo cannot use a LOW output as common ground or receive another Uno’s firmware',()=>{
  const layout=circuit();
  layout.wires[1].a='D4';
  assert.equal(solveDC(layout,0,1<<4).servos[0].pin,undefined);
  layout.wires[1].a='GND 1';
  layout.parts.uno2={x:90,z:60};
  layout.wires[2].a='U2 D9';
  assert.equal(solveDC(layout).servos[0].pin,undefined);
});
