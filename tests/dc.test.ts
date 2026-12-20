import {formatResistance,parseResistance,resistanceBands} from '../src/electronics/componentValues.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {boardHoles, colors, getSockets, initial, net, powerExample, rotatePart, type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';

function circuit(...wires:string[][]):Layout {
  return {parts:{uno:{x:-40,z:0},led:{x:50,z:0},resistor:{x:10,z:0}},
    wires:wires.map(([a,b])=>({a,b,color:colors.Red}))};
}

test('board geometry, bus isolation and duplicate boards',()=>{
  assert.equal(boardHoles.breadboard.length,170);
  assert.equal(boardHoles.halfboard.length,400);
  assert.equal(boardHoles.fullboard.length,830);
  assert.equal(net('BBF T+1'),net('BBF T+50'));
  for(const id of ['BBF B+1','BBF T-1','BBF2 T+1','BBH T+1','BBF A1']) assert.notEqual(net(id),net('BBF T+1'));
  assert.equal(net('BBF A63'),net('BBF E63'));
  assert.notEqual(net('BBF E63'),net('BBF F63'));
  const layout=powerExample();
  layout.parts.halfboard2={x:0,z:80};
  const ids=getSockets(layout).map(s=>s.id);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.includes('BBH2 B-25'));
  const rotated=rotatePart(layout,'halfboard')!;
  assert.equal(solveDC(rotated).readings[0].state,'On');
});

test('5 V supply works without firmware through 220 ohms and a complete return',()=>{
  const l=powerExample();
  const led=solveDC(l).readings[0];
  assert.equal(led.source,'5V');
  assert.equal(led.state,'On');
  assert.ok(Math.abs(led.volts+220*led.ma/1000-5)<1e-6);
  assert.equal(led.ma.toFixed(1),'13.8');
  l.wires[0].a='3V3';
  assert.equal(solveDC(l).readings[0].ma.toFixed(1),'6.2');
  l.wires[1].b='BBH B-3';
  assert.equal(solveDC(l).readings[0].state,'Off');
});

test('direct drive fails open, reversed and shorted LEDs do not light',()=>{
  const direct=circuit(['5V','LED +'],['LED −','GND']);
  const led=solveDC(direct).readings[0];
  assert.equal(led.state,'Burned out');
  assert.equal(led.volts,5);
  assert.equal(led.ma,0);
  assert.equal(solveDC(powerExample(),0,0,new Set(['led'])).readings[0].state,'Burned out');
  assert.equal(solveDC(circuit(['5V','LED −'],['LED +','GND'])).readings[0].state,'Reversed');
  assert.match(solveDC(circuit(['5V','BBF T+1'],['BBF T+50','GND'])).fault,/Short circuit/);
  assert.equal(solveDC(circuit(['LED +','BB A1'],['LED −','BB B1'])).readings[0].state,'Bypassed');
});

test('firmware digital outputs can source or sink, input pins float',()=>{
  assert.equal(solveDC(initial).readings[0].state,'Off');
  assert.equal(solveDC(initial,8192).readings[0].state,'On');
  const sink=circuit(['5V','LED +'],['LED −','R1 B'],['R1 A','D4']);
  assert.equal(solveDC(sink).readings[0].state,'Off');
  assert.equal(solveDC(sink,0,16).readings[0].state,'On');
  assert.equal(solveDC(sink,16,16).readings[0].state,'Off');
});

test('series and parallel branches obey current balance',()=>{
  const l=circuit(['5V','R1 A'],['R1 B','R2 B'],['R2 A','LED +'],['LED −','GND']);
  l.parts.resistor2={x:0,z:40};
  assert.equal(solveDC(l).readings[0].ma.toFixed(1),'7.0');
  const pair=circuit(['5V','R1 A'],['R1 B','BB A1'],['BB B1','LED +'],['BB C1','LED2 +'],['LED −','GND'],['LED2 −','GND 2']);
  pair.parts.led2={x:0,z:40};
  const [a,b]=solveDC(pair).readings;
  assert.equal(a.state,'On');
  assert.equal(a.ma,b.ma);
  assert.ok(Math.abs(5-a.volts-220*(a.ma+b.ma)/1000)<1e-6);
});

test('changing an LED color and resistor value changes the solved circuit',()=>{
  const layout=powerExample();
  assert.equal(solveDC(layout).readings[0].ma.toFixed(1),'13.8');
  layout.parts.led.ledColor='blue';
  assert.equal(solveDC(layout).readings[0].ma.toFixed(1),'9.3');
  layout.parts.resistor.resistance=1000;
  assert.equal(solveDC(layout).readings[0].ma.toFixed(1),'2.1');
  assert.equal(rotatePart(layout,'led',2)!.parts.led.ledColor,'blue');
  assert.equal(rotatePart(layout,'resistor',2)!.parts.resistor.resistance,1000);
  assert.equal(solveDC(layout).displays.length,0);
});

test('resistor values round-trip to four- and five-band encodings',()=>{
  assert.deepEqual(resistanceBands(220),['Red','Red','Brown','Gold']);
  assert.deepEqual(resistanceBands(4700),['Yellow','Violet','Red','Gold']);
  assert.equal(resistanceBands(123.4),undefined);
  assert.deepEqual(resistanceBands(1230),['Brown','Red','Orange','Brown','Gold']);
  assert.deepEqual(resistanceBands(.1),['Brown','Black','Silver','Gold']);
  for(const [entry,expected] of [['4.7k',4700],['1 MΩ',1e6],['.47 Ω',.47],['123Ω',123]]) {
    assert.equal(parseResistance(entry as string),expected);
    assert.equal(parseResistance(formatResistance(expected as number)),expected);
  }
  assert.equal(parseResistance('-10'),undefined);
  assert.equal(parseResistance('3k spare'),undefined);
});
