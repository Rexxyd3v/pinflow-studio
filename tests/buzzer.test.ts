import test from 'node:test';
import assert from 'node:assert/strict';
import {buzzerPins,getSockets,initial,snapMount,rotatePart,removePart,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {buzzerStates,type Tones} from '../src/electronics/buzzer.ts';

const wire=(a:string,b:string)=>({a,b,color:'#202020'});
const pos={x:0,z:0};
function sample(layout:Layout,tones:Tones={},on=true) {
  const run=(mask:number)=>solveDC(layout,mask,1<<8);
  return buzzerStates(run(0),on,tones,(pin,high)=>run(high?1<<pin:0));
}
test('active DC indicator requires correct supply and polarity, passive needs alternating voltage',()=>{
  const layout:Layout={parts:{uno:pos,activeBuzzer:pos,activeBuzzer2:pos,passiveBuzzer:pos},wires:[
    wire('5V','ABZ +'),wire('GND','ABZ −'),wire('3V3','ABZ2 +'),wire('GND 1','ABZ2 −'),
    wire('D8','PBZ +'),wire('GND 2','PBZ −')]};
  getSockets(layout);
  assert.deepEqual(sample(layout).map(b=>b.hz),[2300,0,0]);
  assert.equal(sample(layout,{},false)[0].hz,0);
  layout.wires[0]=wire('5V','ABZ −');
  layout.wires[1]=wire('GND','ABZ +');
  assert.match(sample(layout)[0].issue,/Reversed/);
  layout.wires[4]=wire('5V','PBZ +');
  assert.equal(sample(layout,{8:{hz:880,duty:.5}})[2].hz,0);
  layout.wires.pop();
  assert.ok(sample(layout)[2].ma<.001);
});
test('passive drive follows the connected pin and loaded voltage even on LOW samples',()=>{
  const layout:Layout={parts:{uno:pos,passiveBuzzer:pos,resistor:{...pos,resistance:100}},wires:[
    wire('D8','R1 A'),wire('R1 B','PBZ +'),wire('GND','PBZ −')]};
  const tones={8:{hz:440,duty:.5}};
  const [reading]=sample(layout,tones);
  assert.equal(reading.hz,440);
  assert.ok(Math.abs(reading.volts-5*40/165)<.001);
  assert.equal(sample(layout,{9:tones[8]})[0].hz,0);
  assert.equal(sample(layout)[0].hz,0);
  layout.wires.pop();
  assert.equal(sample(layout,tones)[0].hz,0);
});
test('three pitches between buzzer leads, collision checks, rotation and breadboard connectivity',()=>{
  const start:Layout={parts:{uno:initial.parts.uno,breadboard:pos},wires:[]};
  const board=snapMount(start,'activeBuzzer',{x:-3.81,z:-7.62})!;
  assert.deepEqual(board.parts.activeBuzzer.holes,['BB D6','BB D9']);
  assert.equal(snapMount(board,'passiveBuzzer',{x:-3.81,z:-7.62}),undefined);
  board.wires=[wire('5V','BB A6'),wire('GND','BB A9')];
  assert.equal(sample(board)[0].hz,2300);
  const reversed=rotatePart(board,'activeBuzzer',2)!;
  assert.match(sample(reversed)[0].issue,/Reversed/);
  assert.deepEqual(buzzerPins('passiveBuzzer2'),['PBZ2 +','PBZ2 −']);
  assert.equal(sample(removePart(board,'breadboard')).length,0);
});
