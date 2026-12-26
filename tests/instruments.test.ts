import test from 'node:test';
import assert from 'node:assert/strict';
import {powerExample,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {resistance,waveform} from '../src/electronics/instruments.ts';

test('differential meter respects direction, load, isolation and powered circuits',()=>{
  const circuit=powerExample();
  const solved=solveDC(circuit),meter=solved.instruments();
  assert.equal(meter.voltage('5V','GND'),5);
  assert.equal(meter.voltage('GND','5V'),-5);
  assert.equal(meter.voltage('3V3','GND'),3.3);
  assert.equal('instruments' in structuredClone(solved),false);
  assert.equal(meter.voltage('5V',''),null);
  assert.equal(meter.ohms('5V','GND'),null);
  const current=meter.branchCurrents.find(c=>c.id==='resistor');
  assert.ok(current&&Math.abs(Math.abs(current.ma)-solved.readings[0].ma)<.0001);
  assert.equal(solveDC(circuit).readings[0].ma,solved.readings[0].ma);
});
test('scope follows board timing and never assumes a ground shared with another board',()=>{
  const layout:Layout={parts:{uno:{x:0,z:0},nano:{x:90,z:0}},wires:[]};
  const drive={key:'uno',outputs:512,driven:512,tones:{9:{hz:537,duty:.3}}};
  const meter=solveDC(layout,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]).instruments();
  assert.deepEqual(meter.pulse('D9','GND'),drive.tones[9]);
  assert.equal(meter.voltage('5V','NANO GND1'),null);
  assert.equal(meter.pulse('D9','NANO GND1'),undefined);
});
test('passive meter measures resistance, shorts and open circuits',()=>{
  const layout:Layout={parts:{resistor:{x:0,z:0},resistor2:{x:10,z:10}},wires:[]};
  const meter=solveDC(layout).instruments();
  assert.equal(meter.ohms('R1 A','R1 B'),220);
  assert.equal(meter.ohms('R1 A','R1 A'),0);
  assert.equal(meter.ohms('R1 A','R2 A'),Infinity);
  assert.equal(meter.voltage('R1 A','R2 A'),null);
  const pair=[{a:'x',b:'y',ohms:220},{a:'y',b:'z',ohms:220}];
  assert.equal(resistance(pair,'x','z'),440);
  assert.equal(resistance([...pair,{a:'x',b:'z',ohms:440}],'x','z'),220);
});
test('scope detects complete cycles only, resets across gaps and separates channels',()=>{
  const trace=Array.from({length:12},(_,i)=>({ms:i*50,a:i%4===1?5:0,b:3.3}));
  const a=waveform(trace,'a',1000);
  assert.equal(a.pp,5);assert.equal(a.hz,5);assert.equal(a.duty,.25);
  assert.equal(waveform(trace,'b',1000).pp,0);
  assert.equal(waveform(trace,'a',100).hz,undefined);
  assert.equal(waveform([...trace,{ms:600,a:null,b:0}],'a',1000).hz,undefined);
});
